#define _POSIX_C_SOURCE 200809L
#include "queues.h"
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/file.h>
#include <sys/stat.h>
#include <unistd.h>

/* Keep comments and other nodes' rules, including when operators use different
   spellings of one IPv6 address. Replace the policy as one atomic file update. */
static int replaced(char *line, const struct in6_addr *nodes, int count) {
    line[strcspn(line, "#")] = 0;
    char *save = NULL;
    char *op = strtok_r(line, " \t\r\n", &save);
    if (!op) return 0;
    if (!nodes) return strcmp(op, "mode") == 0;
    if (strcmp(op,"test") && strcmp(op,"ignore") && strcmp(op,"normal")) return 0;
    char *arg = strtok_r(NULL, " \t\r\n", &save);
    struct in6_addr addr;
    if (!arg || inet_pton(AF_INET6, arg, &addr) != 1) return 0;
    for (int i = 0; i < count; ++i)
        if (memcmp(&addr, &nodes[i], sizeof(addr)) == 0) return 1;
    return 0;
}

static int write_rules(FILE *in, FILE *out, const struct in6_addr *nodes, int count,
                       const char *directive) {
    char *line = NULL;
    size_t cap = 0;
    int newline = 1, ok = 1;
    while (getline(&line, &cap, in) >= 0) {
        char *copy = strdup(line);
        if (!copy) { ok = 0; break; }
        if (!replaced(copy, nodes, count)) {
            ok = fputs(line, out) >= 0;
            newline = strchr(line, '\n') != NULL;
        }
        free(copy);
        if (!ok) break;
    }
    free(line);
    if (!ok || ferror(in)) return 0;
    if (!newline && fputc('\n', out) == EOF) return 0;
    if (!nodes) return fprintf(out, "mode %s\n", directive) > 0;
    for (int i = 0; i < count; ++i) {
        char addr[INET6_ADDRSTRLEN];
        inet_ntop(AF_INET6, &nodes[i], addr, sizeof(addr));
        if (fprintf(out, "%s %s\n", directive, addr) < 0) return 0;
    }
    return 1;
}

static int update_file(const char *path, const struct in6_addr *nodes, int count,
                       const char *directive) {
    size_t size = strlen(path) + 16;
    char *name = malloc(size);
    if (!name) return 1;
    snprintf(name, size, "%s.lock", path);
    int lock = open(name, O_RDWR | O_CREAT, 0600);
    int result = 1;
    if (lock < 0 || flock(lock, LOCK_EX) != 0) { perror("policy lock"); goto done; }
    Policy *old = policy_load(path);
    if (!old) goto done;
    policy_free(old);
    FILE *in = fopen(path, "r");
    if (!in) { perror(path); goto done; }
    snprintf(name, size, "%s.tmp.XXXXXX", path);
    int fd = mkstemp(name);
    if (fd < 0) { perror("policy tempfile"); fclose(in); goto done; }
    FILE *out = fdopen(fd, "w");
    if (!out) { perror("policy tempfile"); close(fd); unlink(name); fclose(in); goto done; }
    struct stat st;
    int ok = fstat(fileno(in), &st) == 0 && fchmod(fd, st.st_mode & 0777) == 0
             && write_rules(in, out, nodes, count, directive)
             && fflush(out) == 0 && fsync(fd) == 0;
    if (fclose(out) != 0) ok = 0;
    fclose(in);
    if (ok && rename(name, path) == 0) result = 0;
    else { perror("policy update"); unlink(name); }
done:
    if (lock >= 0) close(lock);
    free(name);
    return result;
}

int policy_edit(const char *path, int argc, char **args) {
    if (argc == 2 && strcmp(args[0], "mode") == 0 &&
        (!strcmp(args[1], "mixed") || !strcmp(args[1], "testing-only")))
        return update_file(path, NULL, 0, args[1]);
    if (argc < 3 || strcmp(args[0], "assign") != 0 ||
        (strcmp(args[1],"normal") && strcmp(args[1],"testing") && strcmp(args[1],"ignore"))) {
        fputs("Use assign normal|testing|ignore IPV6 [IPV6 ...] or mode mixed|testing-only\n", stderr);
        return 2;
    }
    int count = argc - 2;
    struct in6_addr *nodes = calloc((size_t)count, sizeof(*nodes));
    if (!nodes) return 1;
    for (int i = 0; i < count; ++i) {
        if (inet_pton(AF_INET6, args[i+2], &nodes[i]) != 1) {
            fprintf(stderr, "Invalid IPv6 address: %s\n", args[i+2]);
            free(nodes); return 2;
        }
    }
    int rc = update_file(path, nodes, count, !strcmp(args[1],"testing") ? "test" : args[1]);
    free(nodes);
    return rc;
}
