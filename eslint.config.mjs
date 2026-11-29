// Static safety net, deliberately narrow: catches references to names that do not
// exist (a runtime ReferenceError), which unit tests and the build do not detect.
import globals from 'globals';

export default [
  {ignores:['node_modules/**','.next/**','frontend/dist/**','public/**','app/.well-known/**']},
  {
    files:['**/*.{js,jsx,mjs}'],
    languageOptions:{
      ecmaVersion:'latest',sourceType:'module',
      parserOptions:{ecmaFeatures:{jsx:true}},
      globals:{...globals.browser,...globals.node}
    },
    rules:{'no-undef':'error'}
  }
];
