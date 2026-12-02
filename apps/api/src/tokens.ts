/** DI tokens: every external dependency is injected through a port token, never imported directly. */
export const CONFIG = Symbol('CONFIG');
export const DATABASE = Symbol('DATABASE');
export const AUTH_PORT = Symbol('AUTH_PORT');
export const STORAGE_PORT = Symbol('STORAGE_PORT');
