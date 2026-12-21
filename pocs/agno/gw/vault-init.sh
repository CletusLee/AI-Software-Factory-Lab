#!/bin/sh
set -eu
export VAULT_ADDR=http://vault:8200
export VAULT_TOKEN="$(cat /root-token)"
umask 077
for name in payment insurance worker insurance-worker; do
  # Local dev Vault is in-memory. Preserve identity across a Compose restart.
  if ! vault kv get -field=token "secret/gw/$name" > "/tokens/$name.new" 2>/dev/null; then
    if [ -s "/tokens/$name" ]; then
      vault kv put "secret/gw/$name" token=- < "/tokens/$name" >/dev/null
    else
      head -c 32 /dev/urandom | base64 | tr -d '\n' | vault kv put "secret/gw/$name" token=- >/dev/null
    fi
    vault kv get -field=token "secret/gw/$name" > "/tokens/$name.new"
  fi
  test -s "/tokens/$name.new"
  mv "/tokens/$name.new" "/tokens/$name"
  case "$name" in payment|insurance) cp "/tokens/$name" "/$name/$name";; esac
done
