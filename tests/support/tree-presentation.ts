// These recordings predate the shared presentation endpoint.
export function emptyPresentation(treeId: number, view: string | null) {
  return {
    treeId,
    version: 0,
    value: view?.startsWith('layout:')
      ? {}
      : {
          backgroundColor: '#f5f0e6',
          pattern: 'dots',
          font: 'be-vietnam',
          fontSize: 14,
          imageOpacity: 0.15,
          decorations: [],
        },
  };
}
