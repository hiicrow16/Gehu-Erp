// Models added by later phases register here so the backup download includes them without editing backup.js.
const list = [];
module.exports = { add: (...models) => { for (const m of models) if (!list.includes(m)) list.push(m); }, list: () => list.slice() };
