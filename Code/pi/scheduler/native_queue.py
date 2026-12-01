"""Bindings for the C queue selector used by the standalone upload worker."""
import ctypes as c
from pathlib import Path

HERE = Path(__file__).resolve().parent / "c"
DEFAULT_POLICY = HERE / "nodes.conf"


GENERAL, TESTING, IGNORED = range(3)


class NativePolicy:
    def __init__(self, path):
        self.path = Path(path).resolve()
        self.lib = c.CDLL(str(HERE / "libwisunqueue.so"))
        self.lib.policy_load.argtypes = [c.c_char_p]
        self.lib.policy_load.restype = c.c_void_p
        self.lib.policy_free.argtypes = [c.c_void_p]
        self.lib.policy_free.restype = None
        self.lib.policy_role.argtypes = [c.c_void_p, c.c_char_p, c.c_char_p]
        self.lib.policy_testing_only.argtypes = [c.c_void_p]
        self.lib.queues_select.argtypes = [c.c_void_p, c.POINTER(c.c_char_p), c.c_size_t,
                                           c.c_char_p, c.POINTER(c.c_uint)]
        self.handle = None
        self.version = None
        self.refresh()

    def refresh(self):
        info = self.path.stat()
        version = info.st_ino, info.st_mtime_ns, info.st_size
        if version == self.version:
            return False
        new = self.lib.policy_load(bytes(self.path))
        if not new:
            raise ValueError(f"cannot load queue policy from {self.path}")
        self.close()
        self.handle, self.version = new, version
        return True

    def close(self):
        if self.handle:
            self.lib.policy_free(self.handle)
            self.handle = None
            self.version = None

    @property
    def testing_only(self):
        return bool(self.lib.policy_testing_only(self.handle))

    def role(self, node, temporary=None):
        return self.lib.policy_role(self.handle, node.encode(), temporary.encode() if temporary else None)

    def ignores(self, node):
        return self.role(node) == IGNORED

    def can_deliver(self, node, temporary):
        role = self.role(node, temporary)
        return role == TESTING or (role == GENERAL and not self.testing_only)

    def choose(self, nodes, temporary, phase):
        names = (c.c_char_p * len(nodes))(*(r["node"].encode() for r in nodes))
        cursor = c.c_uint(phase)
        index = self.lib.queues_select(self.handle, names, len(nodes),
                                       temporary.encode() if temporary else None, c.byref(cursor))
        if index < -1:
            raise RuntimeError("C scheduler could not build its queues")
        return (nodes[index] if index >= 0 else None), cursor.value
