CC ?= cc
CFLAGS ?= -std=c11 -Wall -Wextra -Wpedantic -O2
.PHONY: all demo test clean
all: queue-scheduler libwisunqueue.so
queue-scheduler: queue_main.c policy_edit.c queues.c queues.h
	$(CC) $(CPPFLAGS) $(CFLAGS) $(LDFLAGS) -o $@ queue_main.c policy_edit.c queues.c
libwisunqueue.so: queues.c queues.h
	$(CC) $(CPPFLAGS) $(CFLAGS) $(LDFLAGS) -fPIC -shared -o $@ queues.c
demo: queue-scheduler
	./queue-scheduler nodes.conf fd12:3456::eae:5fff:fe52:66da < demo.events
test: all
	PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s .. -p 'test_*.py' -v
clean:
	$(RM) queue-scheduler libwisunqueue.so
