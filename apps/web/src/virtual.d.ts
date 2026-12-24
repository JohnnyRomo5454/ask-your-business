declare module 'virtual:first' {
  const first: Record<'en' | 'es', import('./first.ts').FirstView>;
  export default first;
}
declare module '*.css';
