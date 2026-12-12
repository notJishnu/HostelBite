export function requireLocalDocker(endpoint, env = process.env) {
  if (env.DOCKER_HOST || env.DOCKER_CONTEXT || env.DOCKER_TLS_VERIFY || env.DOCKER_CERT_PATH)
    throw new Error('Docker overrides are ambiguous for isolated SQL tests.');
  if (!/^(unix:\/\/\/[^\r\n]+|npipe:\/\/\/\/\.\/pipe\/[^\r\n]+)$/.test(endpoint.trim()))
    throw new Error('A local Docker socket context is required.');
}

export function requireTestIdentity(actual, database, marker) {
  if (actual !== `${database}|${marker}|true`)
    throw new Error('Test database identity or Unix socket verification failed.');
}
