// Whether a piece of code in a line is a path of a file: it gets the colour of a path and a press copies it. Only what
// looks like one for sure: `and/or` and `console.log` are words.
const NAMES = /\.(?:md|txt|json|ya?ml|toml|ini|conf|env|lock|log|csv|xml|html?|css|scss|m?[jt]sx?|vue|php|py|go|rs|java|kts?|c|h|cpp|hpp|cs|rb|sh|ps1|sql|svg|png|jpe?g|gif|webp|pdf|docx|xlsx|zip)$/i;

export function isPath(text: string): boolean {
  if (text.length > 260 || /[\s<>"|?*'`(){}=;,]/.test(text) || /^[a-z]+:\/\//i.test(text)) {
    return false;
  }
  const bare = text.replace(/:\d+(?:[:-]\d+)?$/, '');
  const parts = bare.split(/[\\/]/);
  if (parts.length === 1) {
    return NAMES.test(bare) && /^[\w.-]+$/.test(bare) && bare !== 'console.log';
  }
  return /^(?:[a-z]:[\\/]|~?[\\/]|\.{1,2}[\\/])/i.test(bare) ? bare.length > 2 && parts.some(p => /\w/.test(p))
    : NAMES.test(bare) || (parts.length > 2 && parts.every((p, i) => p !== '' || i === parts.length - 1) && !/^\d/.test(bare));
}
