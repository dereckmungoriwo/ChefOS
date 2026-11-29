/* =============================================================
   DEMO ACCOUNTS: prototype only.
   Passwords sit in plain text in the browser, which is NOT secure.
   When Django is ready, delete this file: pages/login.js will call
   POST /api/auth/login/ instead and the server decides the role.
============================================================= */

const DEMO_USERS = [
  { username: 'dereck',  password: 'manager123', name: 'Dereck Mungoriwo', role: 'manager' },
  { username: 'cashier', password: 'cashier123', name: 'Demo Cashier',     role: 'cashier' },
  { username: 'chef',    password: 'chef123',    name: 'Demo Chef',        role: 'chef' }
];
