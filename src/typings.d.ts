/** Markdown базы знаний подключается как текст (angular.json → loader). */
declare module '*.md' {
  const content: string;
  export default content;
}
