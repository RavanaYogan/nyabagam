/**
 * Stand-in for the `server-only` package under the test runner.
 *
 * That package exists to throw if server code is ever pulled into a client
 * bundle, which is exactly the guard we want in the app. A test importing a
 * repository directly is not that mistake, so it is aliased away here rather
 * than dropping the guard from the source.
 */
export {};
