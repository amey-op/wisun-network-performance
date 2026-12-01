#ifndef WISUN_QUEUES_H
#define WISUN_QUEUES_H
#include <stddef.h>
#include <stdint.h>
#include <arpa/inet.h>

typedef struct Policy Policy;
typedef struct QueueSet QueueSet;
enum Role { GENERAL, TESTING, IGNORED };
enum { SLOT_SECONDS = 20, FRESH_SECONDS = 120 };

typedef struct {
    char node[INET6_ADDRSTRLEN];
    int64_t stamp;
    char *payload; /* Caller frees after a successful take. */
    enum Role role;
} Reading;

Policy *policy_load(const char *path);
void policy_free(Policy *policy);
int policy_testing_only(const Policy *policy);
int policy_edit(const char *path, int argc, char **args);
int policy_role(const Policy *policy, const char *node, const char *temporary_test);
QueueSet *queues_new(const Policy *policy);
void queues_free(QueueSet *set);
void queues_reconfigure(QueueSet *set, const Policy *policy, const char *temporary_test);
int queues_offer(QueueSet *set, const char *node, int64_t stamp, const char *payload,
                 const char *temporary_test);
int queues_take(QueueSet *set, int64_t now, unsigned *phase, Reading *result);
/* Worker bridge: input order is durable FIFO order. Returns index, -1 empty, -2 error. */
int queues_select(const Policy *policy, const char **nodes, size_t count,
                  const char *temporary_test, unsigned *phase);
#endif
