/** How the PC's own PostgreSQL is created and started. */
function databaseOptions({ databaseDir, password, port }) {
  return {
    databaseDir,
    user: 'postgres',
    password,
    port,
    persistent: true,
    // The same text rules on every PC. Without these the database takes the
    // Windows or Mac language settings, and one that is not UTF-8 cannot hold
    // Arabic names.
    initdbFlags: ['--encoding=UTF8', '--locale=C', '--locale-provider=builtin', '--builtin-locale=C.UTF-8'],
    postgresFlags: ['-c', 'listen_addresses=127.0.0.1'],
  };
}

module.exports = { databaseOptions };
