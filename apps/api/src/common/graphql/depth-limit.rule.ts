import {
  type DocumentNode,
  type FragmentDefinitionNode,
  GraphQLError,
  Kind,
  type SelectionNode,
  type SelectionSetNode,
  type ValidationRule,
} from 'graphql';

/** One document's fragments, and the depth of each one measured so far. */
interface Walk {
  readonly fragments: ReadonlyMap<string, FragmentDefinitionNode>;
  /**
   * A fragment's depth does not depend on where it is spread, so each is measured once.
   * Without this, fragments that spread the next one twice cost 2^n walks: a 1 KB request
   * could block the event loop for seconds, before authentication or throttling.
   */
  readonly memo: Map<string, number>;
}

/** Introspection (`__schema`, `__type`, `__typename`) is not data and does not count. */
const INTROSPECTION_PREFIX = '__';

function selectionSetDepth(
  set: SelectionSetNode,
  walk: Walk,
  visiting: ReadonlySet<string>,
): number {
  return Math.max(0, ...set.selections.map((node) => selectionDepth(node, walk, visiting)));
}

function fragmentDepth(name: string, walk: Walk, visiting: ReadonlySet<string>): number {
  const known = walk.memo.get(name);
  if (known !== undefined) {
    return known;
  }
  const fragment = walk.fragments.get(name);
  // A cycle is rejected by the spec's NoFragmentCycles rule; here it must only terminate.
  if (fragment === undefined || visiting.has(name)) {
    return 0;
  }
  const depth = selectionSetDepth(fragment.selectionSet, walk, new Set([...visiting, name]));
  walk.memo.set(name, depth);
  return depth;
}

function selectionDepth(node: SelectionNode, walk: Walk, visiting: ReadonlySet<string>): number {
  switch (node.kind) {
    case Kind.FIELD:
      if (node.name.value.startsWith(INTROSPECTION_PREFIX)) {
        return 0;
      }
      return 1 + (node.selectionSet ? selectionSetDepth(node.selectionSet, walk, visiting) : 0);
    case Kind.INLINE_FRAGMENT:
      return selectionSetDepth(node.selectionSet, walk, visiting);
    case Kind.FRAGMENT_SPREAD:
      return fragmentDepth(node.name.value, walk, visiting);
  }
}

/**
 * The deepest chain of nested fields in any operation of the document: `{ me { id } }` is 2.
 * Named fragments are followed (each measured once), so they cannot hide depth; inline
 * fragments add none.
 */
export function queryDepth(document: DocumentNode): number {
  const walk: Walk = {
    memo: new Map(),
    fragments: new Map(
      document.definitions
        .filter((definition) => definition.kind === Kind.FRAGMENT_DEFINITION)
        .map((fragment) => [fragment.name.value, fragment]),
    ),
  };
  const depths = document.definitions
    .filter((definition) => definition.kind === Kind.OPERATION_DEFINITION)
    .map((operation) => selectionSetDepth(operation.selectionSet, walk, new Set()));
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
