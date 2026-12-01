#!/usr/bin/env bash
# Creates a private certificate authority (CA) and an HTTPS certificate for
# this server, so phones on the shop network can install the app full screen.
#
#   bash scripts/make-cert.sh 192.168.100.10 [more addresses or hostnames...]
#
# Output in .certs/ (git-ignored):
#   ca.crt      install this ONCE on each phone so it trusts the server
#   ca.key      KEEP PRIVATE: whoever has it can fake any site to those phones
#   server.crt  / server.key   used by the web server
#
# Re-running keeps the existing CA (phones stay trusted) and only renews the
# server certificate, e.g. when the server's address changes.
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "usage: bash scripts/make-cert.sh <server-ip-or-hostname> [...]" >&2
  exit 1
fi

cd "$(dirname "$0")/.."
mkdir -p .certs
cd .certs

if [ ! -f ca.key ]; then
  openssl genrsa -out ca.key 4096 2>/dev/null
  openssl req -x509 -new -key ca.key -sha256 -days 3650 -out ca.crt \
    -subj "/O=Wholesale system/CN=Wholesale system local CA" \
    -addext "basicConstraints=critical,CA:TRUE" \
    -addext "keyUsage=critical,keyCertSign,cRLSign"
  echo "Created new CA: .certs/ca.crt"
fi

san="DNS:localhost,IP:127.0.0.1"
for host in "$@"; do
  if [[ "$host" =~ ^[0-9.]+$ ]]; then san="$san,IP:$host"; else san="$san,DNS:$host"; fi
done

openssl genrsa -out server.key 2048 2>/dev/null
openssl req -new -key server.key -out server.csr -subj "/O=Wholesale system/CN=$1"
# 825 days is the longest validity iPhones accept for a private CA.
# (A real file, not <(...): the Windows build of openssl can't read /dev/fd paths.)
printf "subjectAltName=%s\nbasicConstraints=CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n" "$san" > server.ext
openssl x509 -req -in server.csr -CA ca.crt -CAkey ca.key -CAcreateserial \
  -out server.crt -days 825 -sha256 -extfile server.ext
rm -f server.csr server.ext

echo "Server certificate for: $san"
openssl x509 -in server.crt -noout -enddate
