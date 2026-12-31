/** @param {{ browseId: string, params?: string }} page */
export const pageAddress = ({ browseId, params }) => ({ path: `/music/page/${browseId}`, query: params ? { params } : {} })
