/* ------------------------------------------------------------------ */
/* 12. Deletion                                                        */
/* ------------------------------------------------------------------ */
/** Keep the version chain intact. Deleting the newest version restores the previous one. */
async function relinkVersions(doc) {
  const ops = [];
  const prev = doc.prevId ? await idbGet('documents', doc.prevId) : null;
  const next = doc.supersededBy ? await idbGet('documents', doc.supersededBy) : null;
  if (prev) {
    ops.push({
      store: 'documents',
      type: 'put',
      value: {
        ...prev,
        supersededBy: next ? next.id : null,
        status: next ? 'superseded' : 'indexed'
      }
    });
  }
  if (next) ops.push({ store: 'documents', type: 'put', value: { ...next, prevId: prev ? prev.id : null } });
  return ops;
}

async function deleteDoc(docId) {
  const doc = await idbGet('documents', docId);
  if (!doc) throw new Error('Document not found.');
  const chunks = await reqP(tx('chunks').index('docId').getAll(docId));
  const ops = [
    { store: 'documents', type: 'delete', key: docId },
    { store: 'content', type: 'delete', key: docId },
    ...chunks.map(c => ({ store: 'chunks', type: 'delete', key: c.id })),
    ...(await relinkVersions(doc))
  ];
  await atomic(ops);
  // Verify the deletion actually happened.
  const still = await idbGet('documents', docId);
  if (still) throw new Error('Deletion verification failed — document still present.');
  await audit('doc.delete', docId + ' · ' + doc.title);
  await reloadDocs();
  invalidateIndex();
  return true;
}
