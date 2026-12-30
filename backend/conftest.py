"""For the whole test run.  Under pytest-xdist every worker is one process per core: the maths libraries must not
start threads of their own on top of that (read when numpy is first imported, so set here, before any test module)."""
import os

if "PYTEST_XDIST_WORKER" in os.environ:
    for _var in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS", "NUMBA_NUM_THREADS"):
        os.environ[_var] = "1"
