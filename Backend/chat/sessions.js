function createSessionWatcher(db) {
  return (userId, onSession, onError) => {
    const snapshots = new Map();
    let watching = true;
    const fields = ['userId1', 'userId2'];
    const subscriptions = fields.map((field) => db.collection('session')
      .where(field, '==', userId)
      .onSnapshot((snapshot) => {
        if (!watching) return;
        snapshots.set(field, snapshot);
        if (snapshots.size !== fields.length) return;

        let latest;
        for (const result of snapshots.values()) {
          for (const doc of result.docs) {
            const session = doc.data();
            if (session.userId1 === session.userId2 || !session.createdAt) continue;
            const createdAt = session.createdAt.toMillis();
            if (!latest || createdAt > latest.createdAt ||
                (createdAt === latest.createdAt && doc.id > latest.id)) {
              latest = { id: doc.id, createdAt, status: session.status };
            }
          }
        }
        // Ending the latest match must not reopen an older session.
        onSession(latest?.status === 1 ? latest.id : null);
      }, (error) => {
        if (!watching) return;
        watching = false;
        onError(error);
      }));
    return () => {
      watching = false;
      subscriptions.forEach((unsubscribe) => unsubscribe());
    };
  };
}

module.exports = { createSessionWatcher };
