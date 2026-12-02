#!/bin/sh
# Local PKI for School-in-a-Box (TADR-13 §3): Root CA → Intermediate CA → server certificate.
# BOTH CAs carry critical nameConstraints permitting only school.local (and its sub-domains), so even a
# stolen CA key cannot sign any other name. The root key is destroyed after signing the intermediate;
# only the root FINGERPRINT is kept (it is bound into the signed licence).
set -eu
OUT="${1:-/pki}"
if [ -f "$OUT/server-chain.crt" ]; then echo "pki: already initialised"; exit 0; fi
mkdir -p "$OUT"
cd "$OUT"
umask 077

NC='nameConstraints=critical,permitted;DNS:school.local'

openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -sha256 -days 3650 \
  -keyout root.key -out root.crt -subj '/CN=School-in-a-Box Root CA' \
  -addext 'basicConstraints=critical,CA:TRUE,pathlen:1' -addext 'keyUsage=critical,keyCertSign,cRLSign' -addext "$NC" 2>/dev/null

openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout int.key -out int.csr -subj '/CN=School-in-a-Box Intermediate CA' 2>/dev/null
printf 'basicConstraints=critical,CA:TRUE,pathlen:0\nkeyUsage=critical,keyCertSign,cRLSign\n%s\n' "$NC" > int.ext
openssl x509 -req -sha256 -days 1825 -in int.csr -CA root.crt -CAkey root.key -CAcreateserial -out int.crt -extfile int.ext 2>/dev/null

openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout server.key -out server.csr -subj '/CN=school.local' 2>/dev/null
printf 'basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nsubjectAltName=DNS:school.local\n' > server.ext
openssl x509 -req -sha256 -days 825 -in server.csr -CA int.crt -CAkey int.key -CAcreateserial -out server.crt -extfile server.ext 2>/dev/null
cat server.crt int.crt > server-chain.crt

# Self-check: the legitimate chain verifies; a certificate for ANY other name is rejected by nameConstraints.
openssl verify -CAfile root.crt -untrusted int.crt server.crt >/dev/null
openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -keyout evil.key -out evil.csr -subj '/CN=bank.example' 2>/dev/null
printf 'basicConstraints=critical,CA:FALSE\nsubjectAltName=DNS:bank.example\n' > evil.ext
openssl x509 -req -sha256 -days 1 -in evil.csr -CA int.crt -CAkey int.key -CAcreateserial -out evil.crt -extfile evil.ext 2>/dev/null
if openssl verify -CAfile root.crt -untrusted int.crt evil.crt > evil.verify 2>&1; then
  echo 'pki: FAIL — a certificate outside school.local verified'; exit 1
fi
grep -qi 'subtree violation' evil.verify || { cat evil.verify; echo 'pki: FAIL — unexpected rejection reason'; exit 1; }
echo 'rejected: bank.example (permitted subtree violation)' > constraint-check.txt
rm -f evil.* root.key ./*.csr ./*.ext ./*.srl

openssl x509 -in root.crt -noout -fingerprint -sha256 | sed 's/^.*=//' > root.fingerprint
chmod 0644 root.crt int.crt server.crt server-chain.crt root.fingerprint constraint-check.txt
chmod 0640 server.key int.key
echo "pki: ready (root SHA-256 $(cat root.fingerprint))"
