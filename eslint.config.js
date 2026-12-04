import ts from 'typescript-eslint'
import hooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
export default ts.config({ignores:['node_modules/**','dist/**','coverage/**','test-results/**','playwright-report/**']},...ts.configs.recommended,{files:['**/*.{ts,tsx}'],languageOptions:{globals:{...globals.browser,...globals.node}},plugins:{'react-hooks':hooks},rules:{'react-hooks/rules-of-hooks':'error','@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_'}]}})
