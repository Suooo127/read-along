// Pure cooldown gate. Persistence belongs to the host application's book
// state, so this module is safe to test and cannot write hidden state.
function applyInviteCooldown(decision = {}, { lastInviteAt = null, now = Date.now() } = {}) {
  if (decision.speak !== true || !lastInviteAt || !Number.isFinite(Date.parse(lastInviteAt))) {
    return decision;
  }

  const elapsedMs = now - Date.parse(lastInviteAt);
  const cooldownMs = Math.max(0, Number(decision.cooldown || 0)) * 1000;
  if (elapsedMs >= cooldownMs) return decision;

  return {
    ...decision,
    speak: false,
    reason: "cooldown",
    confidence: 0,
    priority: "low",
    intent: "silence",
    mode: "silent",
    blockedBy: "invite_cooldown"
  };
}

module.exports = { applyInviteCooldown };
