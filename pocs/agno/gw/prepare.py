"""Prepare disposable local PKI. Never mount the CA key or other clients' keys."""
import secrets
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parent / ".local"
root.mkdir(exist_ok=True, mode=0o700)


def ssl(*args):
    subprocess.run(["openssl", *args], cwd=root, check=True, capture_output=True)


def generate():
    ssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "7",
        "-subj", "/CN=gw-local-ca", "-keyout", "ca.key", "-out", "ca.pem")
    for name in ("control", "provider", "apisix", "management", "edge", "ui"):
        dns = "knowledge.gw.test" if name == "edge" else name
        (root / "extensions").write_text(f"subjectAltName=DNS:{dns}\nbasicConstraints=CA:FALSE\n")
        ssl("req", "-newkey", "rsa:2048", "-nodes", "-subj", f"/CN={name}",
            "-keyout", name+".key", "-out", "request.csr")
        ssl("x509", "-req", "-in", "request.csr", "-CA", "ca.pem", "-CAkey",
            "ca.key", "-CAcreateserial", "-days", "7", "-extfile", "extensions",
            "-out", name+".pem")
    ssl("genrsa", "-out", "gw-1.key", "2048")
    ssl("rsa", "-in", "gw-1.key", "-pubout", "-out", "gw-1.pem")
    for name in ("vault-root", "postgres-password"):
        (root / name).write_text(secrets.token_hex(32))


if __name__ == "__main__":
    if not (root / "ready").exists():
        generate()
        (root / "ready").touch()
    ssl("x509", "-checkend", "300", "-in", "control.pem", "-noout")
