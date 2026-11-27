const { relative, isAbsolute, sep } = require('node:path');

module.exports = function automaticImagesPlugin({ types }, options) {
  if (!options.root || !isAbsolute(options.root))
    throw new Error('BKB Images requires an absolute application root.');
  return {
    name: 'bkb-automatic-image-jsx',
    visitor: {
      JSXElement(path, state) {
        if (options.enabled === false || state.file.opts.envName === 'production') return;
        const file = relative(options.root, state.filename);
        if (
          isAbsolute(file) ||
          file.startsWith('..' + sep) ||
          file === '..' ||
          file.split(sep).includes('node_modules')
        )
          return;
        const opening = path.node.openingElement;
        const origin = imageOrigin(path, opening.name);
        if (!origin || !opening.loc) return;
        const program = path.findParent((parent) => parent.isProgram());
        if (!state.bkbImageHelper) {
          state.bkbImageHelper = program.scope.generateUidIdentifier('bkbImage');
          program.unshiftContainer(
            'body',
            types.importDeclaration(
              [types.importSpecifier(state.bkbImageHelper, types.identifier('automaticImage'))],
              types.stringLiteral('@bkbdev/core/images/automatic'),
            ),
          );
        }
        const replacement = program.scope.generateUidIdentifier('BkbImage');
        const original = types.isJSXIdentifier(opening.name)
          ? types.identifier(opening.name.name)
          : types.memberExpression(
              types.identifier(opening.name.object.name),
              types.identifier(opening.name.property.name),
            );
        const imports = program.get('body').filter((statement) => statement.isImportDeclaration());
        imports[imports.length - 1].insertAfter(
          types.variableDeclaration('const', [
            types.variableDeclarator(
              replacement,
              types.callExpression(types.cloneNode(state.bkbImageHelper), [
                original,
                types.stringLiteral(origin),
                appRender(types, program),
              ]),
            ),
          ]),
        );
        opening.name = types.jsxIdentifier(replacement.name);
        if (path.node.closingElement)
          path.node.closingElement.name = types.jsxIdentifier(replacement.name);
        if (!opening.attributes.some((attribute) => attribute.name?.name === 'bkbSource')) {
          opening.attributes.unshift(
            types.jsxAttribute(
              types.jsxIdentifier('bkbSource'),
              types.jsxExpressionContainer(
                types.valueToNode({
                  file: file.split(sep).join('/'),
                  line: opening.loc.start.line,
                  column: opening.loc.start.column + 1,
                }),
              ),
            ),
          );
        }
      },
    },
  };
};
// `(Type, props) => <Type {...props} />`, written into the app file so the image element is
// compiled by the app's own JSX runtime: NativeWind (react-native-css-interop) and other
// className runtimes style the image as they would without BKB.
function appRender(types, program) {
  const type = program.scope.generateUidIdentifier('BkbImageType');
  const props = program.scope.generateUidIdentifier('bkbImageProps');
  const name = types.jsxIdentifier(type.name);
  return types.arrowFunctionExpression(
    [type, props],
    types.jsxElement(
      types.jsxOpeningElement(name, [types.jsxSpreadAttribute(types.cloneNode(props))], true),
      null,
      [],
      true,
    ),
  );
}
function imageOrigin(path, name) {
  let binding;
  let imported;
  if (name.type === 'JSXIdentifier') {
    binding = path.scope.getBinding(name.name)?.path;
    if (!binding?.isImportSpecifier() || binding.node.importKind === 'type') return;
    imported = binding.node.imported.name;
  } else if (name.type === 'JSXMemberExpression' && name.object.type === 'JSXIdentifier') {
    binding = path.scope.getBinding(name.object.name)?.path;
    if (!binding?.isImportNamespaceSpecifier() && !binding?.isImportDefaultSpecifier()) return;
    imported = name.property.name;
  }
  const declaration = binding?.parentPath?.node;
  if (declaration?.type !== 'ImportDeclaration' || declaration.importKind === 'type') return;
  if (
    declaration.source.value === 'react-native' &&
    ['Image', 'ImageBackground'].includes(imported)
  )
    return 'react-native-image';
  if (declaration.source.value === 'expo-image' && imported === 'Image') return 'expo-image';
}
