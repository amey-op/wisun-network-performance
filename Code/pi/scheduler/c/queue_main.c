#define _POSIX_C_SOURCE 200809L
#include "queues.h"
#include <errno.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>

/* The stream clock is the arrival or slot time. Replaying it requires no sleeps. */
static int run(FILE *f, const char *path, const char *temporary_test) {
    struct stat previous;
    if (stat(path, &previous) != 0) { perror(path); return 1; }
    Policy *p = policy_load(path);
    if (!p) return 1;
    QueueSet *s = queues_new(p);
    if (!s) { policy_free(p); return 1; }
    char *line = NULL;
    size_t cap = 0, number = 0;
    int64_t clock = 0, last_slot = -SLOT_SECONDS;
    unsigned phase = 0;
    int rc = 0;
    while (getline(&line, &cap, f) >= 0) {
        ++number;
        line[strcspn(line, "\r\n")] = '\0';
        char *save = NULL;
        char *op = strtok_r(line, " \t", &save);
        if (!op || op[0]=='#') continue;
        char *arg = strtok_r(NULL, " \t", &save), *end;
        errno = 0;
        if (!arg) goto invalid;
        int64_t t = strtoll(arg, &end, 10);
        if (errno || *end || t < clock) goto invalid;
        clock = t;
        struct stat current;
        if (stat(path, &current) != 0) { perror(path); rc = 1; break; }
        if (current.st_ino != previous.st_ino || current.st_size != previous.st_size ||
            current.st_mtim.tv_sec != previous.st_mtim.tv_sec ||
            current.st_mtim.tv_nsec != previous.st_mtim.tv_nsec) {
            Policy *updated = policy_load(path);
            if (!updated) { rc = 1; break; }
            queues_reconfigure(s, updated, temporary_test);
            policy_free(p);
            p = updated;
            previous = current;
        }
        if (strcmp(op, "sample")==0) {
            char *node = strtok_r(NULL, " \t", &save);
            if (!node || !save) goto invalid;
            char *payload = save + strspn(save, " \t");
            if (!*payload || queues_offer(s,node,t,payload,temporary_test)<0) goto invalid;
        } else if (strcmp(op, "slot")==0 && !strtok_r(NULL, " \t", &save)) {
            if (last_slot >= 0 && t - last_slot < SLOT_SECONDS) continue;
            last_slot = t;
            Reading r;
            if (queues_take(s, t, &phase, &r)) {
                printf("%" PRId64 "\t%s\t%s\t%" PRId64 "\t%s\n", t,
                       r.role == TESTING ? "test" : "general", r.node, r.stamp, r.payload);
                fflush(stdout);
                free(r.payload);
            }
        } else goto invalid;
        continue;
invalid:
        fprintf(stderr, "Invalid event at line %zu (times must be nonnegative and nondecreasing)\n", number);
        rc = 1; break;
    }
    if (ferror(f)) { perror("events"); rc = 1; }
    free(line); queues_free(s); policy_free(p);
    return rc;
}

int main(int argc, char **argv) {
    if (argc >= 3 && (!strcmp(argv[2], "assign") || !strcmp(argv[2], "mode")))
        return policy_edit(argv[1], argc-2, argv+2);
    if (argc < 2 || argc > 3) {
        fprintf(stderr, "Usage: %s CONFIG [TEST_NODE] < EVENTS\n"
                        "       %s CONFIG assign normal|testing|ignore IPV6 [IPV6 ...]\n"
                        "       %s CONFIG mode mixed|testing-only\n", argv[0], argv[0], argv[0]);
        return 2;
    }
    const char *test = argc == 3 ? argv[2] : NULL;
    struct in6_addr addr;
    if (test && inet_pton(AF_INET6, test, &addr) != 1) {
        fprintf(stderr, "Invalid test IPv6 address\n");
        return 2;
    }
    return run(stdin, argv[1], test);
}
