#define _POSIX_C_SOURCE 200809L
#include "queues.h"
#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct Rule {
    struct in6_addr addr;
    enum Role role;
    struct Rule *next;
} Rule;

struct Policy { unsigned test_weight, general_weight; int testing_only; Rule *rules; };

static int weight(const char *s, unsigned *out) {
    if (!s || !isdigit((unsigned char)*s)) return 0;
    char *end;
    long n = strtol(s, &end, 10);
    if (*end || n < 1 || n > 100) return 0;
    *out = (unsigned)n;
    return 1;
}

static int add_rule(Policy *p, const char *s, enum Role role) {
    struct in6_addr addr;
    if (!s || inet_pton(AF_INET6, s, &addr) != 1) return 0;
    Rule *r = malloc(sizeof(*r));
    if (!r) return 0;
    *r = (Rule){.addr=addr, .role=role, .next=p->rules};
    p->rules = r;
    return 1;
}

void policy_free(Policy *p) {
    if (!p) return;
    while (p->rules) {
        Rule *next = p->rules->next;
        free(p->rules);
        p->rules = next;
    }
    free(p);
}

Policy *policy_load(const char *path) {
    FILE *f = fopen(path, "r");
    if (!f) { perror(path); return NULL; }
    Policy *p = calloc(1, sizeof(*p));
    if (!p) { fclose(f); return NULL; }
    p->test_weight = 2;
    p->general_weight = 1;
    char *line = NULL;
    size_t cap = 0, number = 0;
    while (getline(&line, &cap, f) >= 0) {
        ++number;
        line[strcspn(line, "#")] = '\0';
        const char *ws = " \t\r\n";
        char *save = NULL;
        char *op = strtok_r(line, ws, &save);
        if (!op) continue;
        char *arg = strtok_r(NULL, ws, &save);
        int ok;
        if (strcmp(op, "weights") == 0) {
            char *general = strtok_r(NULL, ws, &save);
            ok = weight(arg, &p->test_weight) && weight(general, &p->general_weight);
        } else if (strcmp(op, "mode") == 0) {
            ok = arg && (strcmp(arg, "mixed") == 0 || strcmp(arg, "testing-only") == 0);
            if (ok) p->testing_only = strcmp(arg, "testing-only") == 0;
        } else {
            enum Role role = GENERAL;
            if (strcmp(op, "test") == 0) role = TESTING;
            if (strcmp(op, "ignore") == 0) role = IGNORED;
            ok = (role != GENERAL || strcmp(op, "normal") == 0) && add_rule(p, arg, role);
        }
        if (!ok || strtok_r(NULL, ws, &save)) {
            fprintf(stderr, "%s:%zu: invalid queue rule\n", path, number);
            policy_free(p); p = NULL; break;
        }
    }
    if (ferror(f)) { perror(path); policy_free(p); p = NULL; }
    free(line);
    fclose(f);
    return p;
}

int policy_testing_only(const Policy *p) { return p->testing_only; }

int policy_role(const Policy *p, const char *node, const char *temporary_test) {
    struct in6_addr addr, temporary;
    if (!node || inet_pton(AF_INET6, node, &addr) != 1) return -1;
    int role = GENERAL;
    if (temporary_test && inet_pton(AF_INET6, temporary_test, &temporary)==1
        && memcmp(&temporary, &addr, sizeof(addr))==0) role = TESTING;
    int explicit_role = -1;
    for (Rule *r=p->rules; r; r=r->next) {
        if (memcmp(&addr, &r->addr, sizeof(addr)) != 0) continue;
        if (r->role == IGNORED) return IGNORED;
        if (explicit_role < 0) explicit_role = r->role;
    }
    return explicit_role < 0 ? role : explicit_role;
}

/* A node remains in the registry after dispatch to reject duplicate or late samples.
   Only nodes with a pending reading are linked into one of the two scheduling FIFOs. */
typedef struct Node {
    struct Node *registered_next, *queue_next;
    Reading reading;
} Node;
typedef struct { Node *head, *tail; } Fifo;
struct QueueSet { const Policy *policy; Node *registry; Fifo queues[2]; };

QueueSet *queues_new(const Policy *p) {
    QueueSet *s = calloc(1, sizeof(*s));
    if (s) s->policy = p;
    return s;
}
void queues_free(QueueSet *s) {
    if (!s) return;
    Node *n = s->registry;
    while (n) {
        Node *next = n->registered_next;
        free(n->reading.payload); free(n); n = next;
    }
    free(s);
}
static void append(Fifo *q, Node *n) {
    n->queue_next = NULL;
    if (q->tail) q->tail->queue_next = n;
    else q->head = n;
    q->tail = n;
}

int queues_offer(QueueSet *s, const char *node, int64_t stamp, const char *payload,
                 const char *temporary_test) {
    struct in6_addr addr;
    char key[INET6_ADDRSTRLEN];
    int role = policy_role(s->policy, node, temporary_test);
    if (role < 0 || stamp < 0 || !payload) return -1;
    if (role == IGNORED) return 0;
    inet_pton(AF_INET6, node, &addr);
    inet_ntop(AF_INET6, &addr, key, sizeof(key));
    Node *n = s->registry;
    while (n && strcmp(n->reading.node, key)) n = n->registered_next;
    if (n && stamp <= n->reading.stamp) return 0;
    char *copy = strdup(payload);
    if (!copy) return -1;
    if (!n) {
        n = calloc(1, sizeof(*n));
        if (!n) { free(copy); return -1; }
        strcpy(n->reading.node, key);
        n->registered_next = s->registry;
        s->registry = n;
    }
    if (!n->reading.payload) {
        n->reading.role = (enum Role)role;
        append(&s->queues[role], n);
    }
    free(n->reading.payload);
    n->reading.payload = copy;
    n->reading.stamp = stamp;
    return 1;
}

static Node *pop(Fifo *q) {
    Node *n = q->head;
    q->head = n->queue_next;
    if (!q->head) q->tail = NULL;
    n->queue_next = NULL;
    return n;
}

void queues_reconfigure(QueueSet *s, const Policy *p, const char *temporary_test) {
    Fifo moved[2] = {{0}};
    for (int old = GENERAL; old <= TESTING; ++old) {
        Fifo original = s->queues[old];
        s->queues[old] = (Fifo){0};
        while (original.head) {
            Node *node = pop(&original);
            int role = policy_role(p, node->reading.node, temporary_test);
            if (role == IGNORED) {
                free(node->reading.payload);
                node->reading.payload = NULL;
                continue;
            }
            node->reading.role = (enum Role)role;
            append(role == old ? &s->queues[old] : &moved[role], node);
        }
    }
    for (int role = GENERAL; role <= TESTING; ++role)
        while (moved[role].head) append(&s->queues[role], pop(&moved[role]));
    s->policy = p;
}

int queues_take(QueueSet *s, int64_t now, unsigned *phase, Reading *out) {
    unsigned tw = s->policy->test_weight;
    unsigned cycle = tw + s->policy->general_weight;
    unsigned at = *phase % cycle;
    enum Role preferred = s->policy->testing_only || at < tw ? TESTING : GENERAL;
    int groups = s->policy->testing_only ? 1 : 2;
    for (int i=0; i<groups; ++i) {
        enum Role role = i == 0 ? preferred : (preferred == TESTING ? GENERAL : TESTING);
        Fifo *q = &s->queues[role];
        while (q->head) {
            Node *n = pop(q);
            if (now - n->reading.stamp > FRESH_SECONDS) {
                free(n->reading.payload); n->reading.payload = NULL; continue;
            }
            *out = n->reading;
            n->reading.payload = NULL;
            /* A borrowed slot consumes this turn; no banked credits. */
            *phase = s->policy->testing_only ? 0 : (at + 1) % cycle;
            return 1;
        }
    }
    return 0;
}

int queues_select(const Policy *p, const char **nodes, size_t count,
                  const char *temporary_test, unsigned *phase) {
    QueueSet *s = queues_new(p);
    if (!s) return -2;
    int selected = -1;
    for (size_t i=0; i<count; ++i) {
        char index[32];
        snprintf(index, sizeof(index), "%zu", i);
        if (queues_offer(s, nodes[i], 1, index, temporary_test) < 0) {
            selected = -2; break;
        }
    }
    Reading reading;
    if (selected != -2 && queues_take(s, 1, phase, &reading)) {
        selected = atoi(reading.payload);
        free(reading.payload);
    }
    queues_free(s);
    return selected;
}
