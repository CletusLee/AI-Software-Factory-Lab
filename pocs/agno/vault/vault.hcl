# Local Vault file-backed configuration for Managed Control Plane (MGD-03).
# In company production deployments, enable TLS (tls_disable = 0) with approved certs
# or connect directly to the company's external Vault cluster.
ui = false
disable_mlock = true

storage "file" {
  path = "/vault/file"
}

listener "tcp" {
  address     = "0.0.0.0:8200"
  tls_disable = 1
}
