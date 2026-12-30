/**
 * Pure change-diff helper for live updates.
 * Compares previous and next snapshots and returns user-facing notification items.
 */

export function diffStateChanges(prev, next, { currentUserId, isAdmin, currencySymbol = '$', getUserName }) {
  const notices = [];
  if (!prev || !next || !Array.isArray(prev.tasks) || !Array.isArray(next.tasks)) {
    return notices;
  }

  const nameOf = typeof getUserName === 'function' ? getUserName : (id) => id || 'Someone';
  const money = (amt) => {
    const n = Number(amt) || 0;
    return `${currencySymbol}${n.toFixed(n % 1 === 0 ? 0 : 2)}`;
  };

  const prevById = new Map(prev.tasks.map((t) => [t.id, t]));

  for (const task of next.tasks) {
    const old = prevById.get(task.id);

    // Brand new task
    if (!old) {
      if (task.assignedTo && task.assignedTo === currentUserId) {
        notices.push({
          title: 'New Task Assigned to You',
          body: `"${task.title}" (${money(task.bounty)})`,
          type: 'success'
        });
      } else if (task.status === 'open') {
        notices.push({
          title: 'New Open Bounty',
          body: `"${task.title}" (${money(task.bounty)}) is available to claim.`,
          type: 'info'
        });
      }
      continue;
    }

    // Existing task newly assigned to current user
    if (old.assignedTo !== task.assignedTo && task.assignedTo === currentUserId && task.status === 'assigned') {
      notices.push({
        title: 'Task Assigned to You',
        body: `"${task.title}" (${money(task.bounty)})`,
        type: 'success'
      });
      continue;
    }

    // Open bounty claimed by someone else
    if (old.status === 'open' && task.status === 'claimed' && task.assignedTo !== currentUserId) {
      notices.push({
        title: 'Bounty Claimed',
        body: `${nameOf(task.assignedTo)} claimed "${task.title}".`,
        type: 'info'
      });
      continue;
    }

    // Claimed/assigned task released back to open
    if ((old.status === 'claimed' || old.status === 'assigned') && task.status === 'open') {
      notices.push({
        title: 'Bounty Available Again',
        body: `"${task.title}" (${money(task.bounty)}) is back open.`,
        type: 'info'
      });
      continue;
    }

    // Task completed -> pending payout (notify Admin)
    if (old.status !== 'pending_payout' && task.status === 'pending_payout' && isAdmin && task.assignedTo !== currentUserId) {
      notices.push({
        title: 'Task Ready for Payout',
        body: `${nameOf(task.assignedTo)} completed "${task.title}" (${money(task.bounty)}).`,
        type: 'success'
      });
      continue;
    }

    // Task marked paid (notify payee)
    if (old.status !== 'paid' && task.status === 'paid' && task.assignedTo === currentUserId) {
      notices.push({
        title: 'Bounty Paid!',
        body: `You were paid ${money(task.bounty)} for "${task.title}".`,
        type: 'success'
      });
    }
  }

  // Site-wide theme change
  if (
    prev.siteSettings &&
    next.siteSettings &&
    (prev.siteSettings.themeMode !== next.siteSettings.themeMode ||
      (next.siteSettings.themeMode === 'site_wide' &&
        prev.siteSettings.defaultThemeId !== next.siteSettings.defaultThemeId))
  ) {
    const themeObj = (next.themes || []).find((t) => t.id === next.siteSettings.defaultThemeId);
    notices.push({
      title: 'Site Theme Updated',
      body:
        next.siteSettings.themeMode === 'site_wide'
          ? `Admin locked theme to ${themeObj ? themeObj.name : next.siteSettings.defaultThemeId}.`
          : 'Per-user theme selection is now enabled.',
      type: 'info'
    });
  }

  return notices;
}
