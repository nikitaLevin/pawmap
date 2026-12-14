import {
  type DocumentNode,
  type FragmentDefinitionNode,
  GraphQLError,
  Kind,
  type SelectionNode,
  type SelectionSetNode,
  type ValidationRule,
} from 'graphql';

type Fragments = ReadonlyMap<string, FragmentDefinitionNode>;

/** Introspection (`__schema`, `__type`, `__typename`) is not data and does not count. */
const INTROSPECTION_PREFIX = '__';

function selectionSetDepth(
  set: SelectionSetNode,
  fragments: Fragments,
  visiting: ReadonlySet<string>,
): number {
  return Math.max(0, ...set.selections.map((node) => selectionDepth(node, fragments, visiting)));
}

function selectionDepth(
  node: SelectionNode,
  fragments: Fragments,
  visiting: ReadonlySet<string>,
): number {
  switch (node.kind) {
    case Kind.FIELD:
      if (node.name.value.startsWith(INTROSPECTION_PREFIX)) {
        return 0;
      }
      return (
        1 + (node.selectionSet ? selectionSetDepth(node.selectionSet, fragments, visiting) : 0)
      );
    case Kind.INLINE_FRAGMENT:
      return selectionSetDepth(node.selectionSet, fragments, visiting);
    case Kind.FRAGMENT_SPREAD: {
      const name = node.name.value;
      const fragment = fragments.get(name);
      // A cycle is rejected by the spec's NoFragmentCycles rule; here it must only terminate.
      if (fragment === undefined || visiting.has(name)) {
        return 0;
      }
      return selectionSetDepth(fragment.selectionSet, fragments, new Set([...visiting, name]));
    }
  }
}

/**
 * The deepest chain of nested fields in any operation of the document: `{ me { id } }` is 2.
 * Named fragments are followed, so they cannot hide depth; inline fragments add none.
 */
export function queryDepth(document: DocumentNode): number {
  const fragments = new Map(
    document.definitions
      .filter((definition) => definition.kind === Kind.FRAGMENT_DEFINITION)
      .map((fragment) => [fragment.name.value, fragment]),
  );
  const depths = document.definitions
    .filter((definition) => definition.kind === Kind.OPERATION_DEFINITION)
    .map((operation) => selectionSetDepth(operation.selectionSet, fragments, new Set()));
  return Math.max(0, ...depths);
}

/** Rejects documents deeper than `maxDepth` during validation, before anything executes. */
export function createDepthLimitRule(maxDepth: number): ValidationRule {
  return (context) => ({
    Document: (document) => {
      const depth = queryDepth(document);
      if (depth > maxDepth) {
        context.reportError(
          new GraphQLError(
            `Query depth ${String(depth)} exceeds the maximum of ${String(maxDepth)}.`,
          ),
        );
      }
    },
  });
}
