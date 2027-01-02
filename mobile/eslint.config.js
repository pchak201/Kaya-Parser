// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  {
    rules: {
      // Reanimated shared values are intentionally mutated via `.value` in
      // event handlers, effects, and worklets. React Compiler's immutability
      // rule does not recognize the Reanimated `.value` setter API.
      'react-hooks/immutability': 'off',
    },
  },
]);
