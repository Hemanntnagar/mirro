export const sqliteStatements = {
  sessionUser:
    "SELECT a.id,a.name,a.email FROM sessions s JOIN accounts a ON s.account_id=a.id WHERE s.token IN (?,?) AND (a.email IS NULL OR s.token LIKE '_____________:v2:%' OR s.token LIKE 'v2:%')",
  boardUser:
    "SELECT a.id,a.name,a.email,g.role FROM sessions s JOIN accounts a ON a.id=s.account_id LEFT JOIN grants g ON g.account=a.id AND g.board=? WHERE s.token IN (?,?) AND (a.email IS NULL OR s.token LIKE '_____________:v2:%' OR s.token LIKE 'v2:%')",
  expireSessions:
    "DELETE FROM sessions WHERE token LIKE '_____________:v2:%' AND token<?",
  addSession: "INSERT INTO sessions VALUES(?,?)",
  ownedWorkspace: "SELECT id FROM workspaces WHERE id=? AND owner=?",
  addWorkspace: "INSERT INTO workspaces VALUES(?,?,?)",
  addBoard: "INSERT INTO boards VALUES(?,?,?,?)",
  addGrant: "INSERT INTO grants VALUES(?,?,?)",
  groupedObjects:
    "SELECT object,json_group_object(field,json(value)) AS data FROM cells WHERE board=? GROUP BY object",
  appendEvent:
    "INSERT OR IGNORE INTO events(board,op,payload,created) VALUES(?,?,?,?)",
  appendCell:
    "INSERT INTO cells(board,object,field,value,stamp) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM events WHERE op=? AND payload=?) ON CONFLICT(board,object,field) DO UPDATE SET value=excluded.value,stamp=excluded.stamp WHERE excluded.stamp > cells.stamp",
  compactionCheck:
    "SELECT seq FROM events WHERE board=? ORDER BY seq DESC LIMIT 1 OFFSET 2500",
  trimEvents: "DELETE FROM events WHERE board=? AND seq<=?",
  compactionCutoff:
    "SELECT seq FROM events WHERE board=? ORDER BY seq DESC LIMIT 1 OFFSET 2000",
  addVersion: "INSERT INTO versions VALUES(?,?,?,?,?)",
  eventBounds:
    "SELECT COALESCE(MAX(seq),0) AS cursor,COALESCE(MIN(seq),0) AS oldest FROM events WHERE board=?",
  eventRange:
    "SELECT seq,payload FROM events WHERE board=? AND seq>? ORDER BY seq LIMIT 1500",
  cursor: "SELECT COALESCE(MAX(seq),0) AS cursor FROM events WHERE board=?",
  snapshot:
    "SELECT object,json_group_object(field,json(value)) AS data,json_group_object(field,stamp) AS stamps FROM cells WHERE board=? GROUP BY object",
  ready: "SELECT id FROM accounts LIMIT 1",
  logout: "DELETE FROM sessions WHERE token IN (?,?)",
  addGuest: "INSERT INTO accounts(id,name) VALUES(?,?)",
  emailOwner: "SELECT id FROM accounts WHERE email=?",
  upgradeGuest:
    "UPDATE accounts SET name=?,email=?,password=? WHERE id=? AND email IS NULL RETURNING id",
  revokeSessions: "DELETE FROM sessions WHERE account_id=?",
  register:
    "INSERT INTO accounts VALUES(?,?,?,?) ON CONFLICT(email) DO NOTHING RETURNING id",
  password: "SELECT password FROM accounts WHERE id=?",
  saveCode:
    "INSERT INTO recovery_codes(account,digest) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET digest=excluded.digest",
  findCode: "SELECT account FROM recovery_codes WHERE digest=?",
  resetPassword:
    "UPDATE accounts SET password=? WHERE id=? AND EXISTS (SELECT 1 FROM recovery_codes WHERE account=? AND digest=?)",
  revokeAfterReset:
    "DELETE FROM sessions WHERE account_id=? AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND password=?)",
  consumeCode: "DELETE FROM recovery_codes WHERE account=? AND digest=?",
  confirmReset: "SELECT id FROM accounts WHERE id=? AND password=?",
  accountByEmail: "SELECT * FROM accounts WHERE email=?",
  refreshPassword: "UPDATE accounts SET password=? WHERE id=? AND password=?",
  workspaces: "SELECT * FROM workspaces WHERE owner=?",
  boards:
    "SELECT b.*,g.role,w.name AS workspace_name FROM boards b JOIN grants g ON b.id=g.board JOIN workspaces w ON w.id=b.workspace WHERE g.account=? ORDER BY b.created DESC",
  invite: "SELECT * FROM invites WHERE code=?",
  acceptInvite: "INSERT OR IGNORE INTO grants VALUES(?,?,?)",
  role: "SELECT role FROM grants WHERE board=? AND account=?",
  markRead: "UPDATE notifications SET read=1 WHERE account=?",
  notifications:
    "SELECT * FROM notifications WHERE account=? ORDER BY created DESC LIMIT 100",
  renameBoard: "UPDATE boards SET name=? WHERE id=?",
  board: "SELECT * FROM boards WHERE id=?",
  objectExists: "SELECT object FROM cells WHERE board=? AND object=? LIMIT 1",
  setPresence:
    "INSERT INTO presence VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(board,client) DO UPDATE SET x=excluded.x,y=excluded.y,seen=excluded.seen",
  presence: "SELECT * FROM presence WHERE board=? AND seen>?",
  expireInvites:
    "DELETE FROM invites WHERE code LIKE '_____________.%' AND code<?",
  addInvite: "INSERT INTO invites VALUES(?,?,?)",
  members:
    "SELECT a.id,a.name,g.role FROM grants g JOIN accounts a ON g.account=a.id WHERE board=?",
  comments: "SELECT * FROM comments WHERE board=? ORDER BY created",
  addComment:
    "INSERT INTO comments(id,board,object,account,name,text,parent,created) VALUES(?,?,?,?,?,?,?,?)",
  mentionCandidates:
    "SELECT a.id,a.name FROM grants g JOIN accounts a ON a.id=g.account WHERE board=?",
  notify:
    "INSERT INTO notifications(id,account,board,text,created) VALUES(?,?,?,?,?)",
  resolve: "UPDATE comments SET resolved=? WHERE board=? AND id=?",
  versions:
    "SELECT id,name,created FROM versions WHERE board=? ORDER BY created DESC",
  version: "SELECT * FROM versions WHERE board=? AND id=?",
  addJob: "INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?)",
  startJob: "UPDATE jobs SET status=?,progress=? WHERE id=?",
  jobProgress: "UPDATE jobs SET progress=75 WHERE id=?",
  addAiComment:
    "INSERT INTO comments(id,board,object,account,name,text,created) VALUES(?,?,?,?,?,?,?)",
  completeJob: "UPDATE jobs SET status=?,progress=?,result=? WHERE id=?",
  failJob: "UPDATE jobs SET status=?,result=? WHERE id=?",
  job: "SELECT * FROM jobs WHERE board=? AND id=?",
  expireJob:
    "UPDATE jobs SET status='failed',result=? WHERE id=? AND status IN ('running','queued')",
  hitQuota: `INSERT INTO quotas(bucket,period,hits) VALUES(?,?,1)
 ON CONFLICT(bucket) DO UPDATE SET period=excluded.period,
 hits=CASE WHEN quotas.period=excluded.period THEN quotas.hits+1 ELSE 1 END
 RETURNING hits`,
  expireQuotas: "DELETE FROM quotas WHERE period<?",
};
