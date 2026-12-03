module.exports = {
  extends: ["eslint:recommended"],
  env: { node: true, es2021: true },
  overrides: [{ files: ["tests/**/*.js"], env: { jest: true } }]
};