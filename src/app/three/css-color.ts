/** Цвет из CSS-переменной (токена). В three.js не хардкодим цвета — читаем их из _tokens.scss. */
export function readCssColor(varName: string, fallbackVar = '--color-text'): string {
  const style = getComputedStyle(document.documentElement);
  const value = style.getPropertyValue(varName).trim();
  return value || style.getPropertyValue(fallbackVar).trim();
}
