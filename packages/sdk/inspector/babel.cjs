const { relative, isAbsolute, sep } = require('node:path');

module.exports = function sourceMetadataPlugin({ types }, options) {
  if (!options.root || !isAbsolute(options.root))
    throw new Error('The source metadata plugin requires an absolute project root.');
  const sourceRoots = options.sourceRoots ?? [];
  if (
    !Array.isArray(sourceRoots) ||
    sourceRoots.length > 16 ||
    sourceRoots.some((root) => typeof root !== 'string' || !isAbsolute(root))
  )
    throw new Error('Inspector sourceRoots must contain at most 16 absolute paths.');
  const roots = [options.root, ...sourceRoots];
  return {
    name: 'bkb-development-source-metadata',
    visitor: {
      JSXOpeningElement(path, state) {
        if (state.file.opts.envName !== 'development') return;
        const filename = relative(options.root, state.filename);
        if (!roots.some((root) => inside(root, state.filename))) return;
        if (state.filename.split(sep).includes('node_modules') || !path.node.loc) return;
        if (path.node.attributes.some((attribute) => attribute.name?.name === '__bkbSource'))
          return;
        const source = {
          file: filename.split(sep).join('/'),
          line: path.node.loc.start.line,
          column: path.node.loc.start.column + 1,
        };
        const program = path.findParent((parent) => parent.isProgram());
        const sourceId = program.scope.generateUidIdentifier('bkbSource');
        program.scope.push({ id: sourceId, init: types.valueToNode(source), kind: 'const' });
        path.node.attributes.push(
          types.jsxAttribute(
            types.jsxIdentifier('__bkbSource'),
            types.jsxExpressionContainer(sourceId),
          ),
        );
      },
    },
  };
};
function inside(root, file) {
  const filename = relative(root, file);
  return !isAbsolute(filename) && filename !== '..' && !filename.startsWith('..' + sep);
}
