import { Fragment, type ComponentProps } from "react";
import { flushSync } from "react-dom";
import { create } from "zustand";
import { Button } from "./components/ui/button";

type Named = { id: string; name: string };
type Dated = { created: number };
type DialogView =
  | { title: "Fill color"; palette: string[] }
  | { title: "Share board"; members: { name: string; role: string }[] }
  | {
      title: "Your boards";
      boards: (Named & { role: string; workspace_name: string })[];
      workspaces: Named[];
    }
  | { title: "Board settings"; name: string }
  | { title: "Account"; user: { name: string; email?: string } }
  | { title: "Create recovery code" | "Reset password"; registered: boolean }
  | { title: "Save your one-time code"; code: string }
  | { title: "Board guide & shortcuts"; guide: string[][]; shortcuts: string[] }
  | { title: "Export board" };
type PanelView =
  | {
      title: "Comments";
      role: string;
      comments: (Named &
        Dated & { text: string; parent?: string; resolved: boolean })[];
    }
  | { title: "Version history"; editable: boolean; versions: (Named & Dated)[] }
  | {
      title: "Notifications";
      items: (Dated & { text: string; read: boolean })[];
    };

const useViews = create<{
  dialog?: DialogView;
  panel?: PanelView;
  dialogKey?: number;
  panelKey?: number;
}>(() => ({}));
type State = {
  tool: string;
  role: string;
  busy: boolean;
  undo: boolean;
  redo: boolean;
};
const useTools = create<State>(() => ({
  tool: "select",
  role: "viewer",
  busy: false,
  undo: false,
  redo: false,
}));
type Action = { onclick?: () => void };
const commands = new WeakMap<HTMLElement, Action>();
let revision = 0;
export const controls = {
  action(element: HTMLElement) {
    const entry = commands.get(element) ?? {};
    commands.set(element, entry);
    return entry;
  },
  update: (state: State) => useTools.setState(state),
  // Mount inputs before the command sets focus or registers callbacks.
  dialog(title: DialogView["title"], props: Omit<DialogView, "title">) {
    flushSync(() =>
      useViews.setState({
        dialogKey: ++revision,
        dialog: { title, ...props } as DialogView,
      }),
    );
  },
  panel(title: PanelView["title"], props: Omit<PanelView, "title">) {
    flushSync(() =>
      useViews.setState({
        panelKey: ++revision,
        panel: { title, ...props } as PanelView,
      }),
    );
  },
};
type ControlProps = ComponentProps<"button"> & {
  "data-tool"?: string;
  "data-ai"?: string;
  "data-icon"?: string;
};
export function Control(props: ControlProps) {
  const {
    id,
    className,
    title,
    "data-tool": tool,
    "data-ai": ai,
    ...rest
  } = props;
  const active = useTools((s) => tool === s.tool);
  const disabled = useTools((s) => {
    const editable = s.role === "owner" || s.role === "editor";
    if (tool)
      return (
        (!editable && !["select", "pan", "comment"].includes(tool)) ||
        (s.role === "viewer" && tool === "comment")
      );
    if (id === "redo" || id === "undo") return !editable || s.busy || !s[id];
    if (ai || id === "generate" || id === "voice") return !editable || s.busy;
    return undefined;
  });
  return (
    <Button
      variant="editor"
      size="editor"
      id={id}
      title={title}
      aria-label={rest["aria-label"] ?? (!rest.children ? title : undefined)}
      data-tool={tool}
      data-ai={ai}
      aria-pressed={tool ? active : undefined}
      disabled={disabled}
      className={[className, active ? "active" : ""].filter(Boolean).join(" ")}
      onClick={(e) => commands.get(e.currentTarget)?.onclick?.()}
      {...rest}
    />
  );
}

export function Dialog() {
  const view = useViews((s) => s.dialog);
  const key = useViews((s) => s.dialogKey);
  if (!view) return null;
  // Each opening gets a fresh uncontrolled form, even when reopening the same dialog.
  return (
    <Fragment key={key}>
      <DialogBody view={view} />
    </Fragment>
  );
}
function DialogBody({ view: v }: { view: DialogView }) {
  switch (v.title) {
    case "Fill color":
      return (
        <div className="swatches">
          {v.palette.map((c) => (
            <Control
              key={c}
              data-color={c}
              title={c}
              style={{ background: c }}
            />
          ))}
        </div>
      );
    case "Export board":
      return (
        <>
          {["SVG", "PNG", "PDF"].map((kind, i) => (
            <Control key={kind} id={"export" + kind} className="primary full">
              {["SVG vector", "PNG image", "PDF / print"][i]}
            </Control>
          ))}
        </>
      );
    case "Board guide & shortcuts":
      return (
        <>
          {v.guide.map(([title, body], i) => (
            <details key={title} className="guide" open={i === 0}>
              <summary>{title}</summary>
              <p>{body}</p>
            </details>
          ))}
          <h3>Keyboard shortcuts</h3>
          {v.shortcuts.map((text) => (
            <div key={text} className="item">
              {text}
            </div>
          ))}
        </>
      );
    case "Board settings":
      return (
        <>
          <input aria-label="Board name" id="rename" defaultValue={v.name} />
          <Control className="primary full" id="renameSave">
            Rename board
          </Control>
          <Control id="allBoards" className="full">
            All boards
          </Control>
        </>
      );
    case "Share board":
      return (
        <>
          <p>People with access</p>
          {v.members.map((m, i) => (
            <div key={i} className="row-between">
              <b>{m.name}</b>
              <span>{m.role}</span>
            </div>
          ))}
          <hr />
          <label htmlFor="inviteRole">Invite with a link</label>
          <select id="inviteRole">
            <option value="editor">Can edit</option>
            <option value="commenter">Can comment</option>
            <option value="viewer">Can view</option>
          </select>
          <Control className="primary full" id="createInvite">
            Create invite link
          </Control>
          <input
            id="inviteLink"
            readOnly
            placeholder="Invite link appears here"
          />
        </>
      );
    case "Your boards":
      return (
        <>
          <div className="workspace-label">WORKSPACES &amp; BOARDS</div>
          {v.boards.map((b) => (
            <Control key={b.id} className="board-item" data-board={b.id}>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                aria-hidden
              >
                <path d="M8 3 6 21M18 3l-2 18M3 9h18M3 15h18" />
              </svg>
              <span>
                {b.name}
                <small> · {b.workspace_name}</small>
              </span>
              <small>{b.role}</small>
            </Control>
          ))}
          <label htmlFor="workspace">Workspace</label>
          <select id="workspace">
            {v.workspaces.map((w) => (
              <option value={w.id} key={w.id}>
                {w.name}
              </option>
            ))}
            <option value="">Create workspace…</option>
          </select>
          <input
            id="workspaceName"
            placeholder="Workspace name"
            hidden={!!v.workspaces.length}
          />
          <label htmlFor="newName">New board</label>
          <input id="newName" placeholder="Board name" />
          <select id="template" aria-label="Board template">
            <option value="">Blank canvas</option>
            <option value="demo">Sprint 24 Retro</option>
            <option value="journey">User journey</option>
            <option value="retro">Retrospective</option>
          </select>
          <Control id="createBoard" className="primary full">
            Create board
          </Control>
        </>
      );
    case "Account":
      return (
        <>
          <p>
            Signed in as <b>{v.user.name}</b>
          </p>
          <label htmlFor="authName">Name (for new account)</label>
          <input id="authName" placeholder="Your name" />
          <label htmlFor="email">Email</label>
          <input id="email" type="email" />
          <label htmlFor="password">Password</label>
          <input id="password" type="password" />
          <div className="row">
            <Control id="login" className="primary">
              Sign in
            </Control>
            <Control id="register" className="primary" hidden={!!v.user.email}>
              Register and keep boards
            </Control>
          </div>
          <Control id="signout" className="full">
            Sign out
          </Control>
          <Control className="full" id="recovery">
            {v.user.email ? "Create recovery code" : "Reset password with code"}
          </Control>
        </>
      );
    case "Create recovery code":
    case "Reset password":
      return (
        <>
          {v.registered ? (
            <p>This replaces your previous code.</p>
          ) : (
            <>
              <label htmlFor="recoveryCode">Recovery code</label>
              <input id="recoveryCode" autoComplete="off" />
            </>
          )}
          <label htmlFor="recoveryPassword">
            {v.registered ? "Current" : "New"} password
          </label>
          <input id="recoveryPassword" type="password" />
          <Control id="submitRecovery" className="primary full">
            Continue
          </Control>
        </>
      );
    case "Save your one-time code":
      return (
        <>
          <p>Store this privately. You will only see it once.</p>
          <input aria-label="Recovery code" readOnly value={v.code} />
        </>
      );
  }
}

export function Panel() {
  const key = useViews((s) => s.panelKey);
  return <PanelBody key={key} />;
}
function PanelBody() {
  const v = useViews((s) => s.panel);
  if (!v) return null;
  switch (v.title) {
    case "Notifications":
      return v.items.length ? (
        <>
          {v.items.map((n, i) => (
            <div key={i} className={n.read ? "item" : "item unread"}>
              {n.text}
              <small>{new Date(n.created).toLocaleString()}</small>
            </div>
          ))}
        </>
      ) : (
        <div className="empty">You are all caught up.</div>
      );
    case "Version history":
      return (
        <>
          {v.editable && (
            <>
              <input id="checkpointName" placeholder="Checkpoint name" />
              <Control id="saveVersion" className="primary full">
                Save checkpoint
              </Control>
            </>
          )}
          {v.versions.map((item) => (
            <div className="item" key={item.id}>
              <b>{item.name}</b>
              <small>{new Date(item.created).toLocaleString()}</small>
              {v.editable && (
                <Control data-restore={item.id}>Restore version</Control>
              )}
            </div>
          ))}
          {!v.versions.length && (
            <div className="empty">No checkpoints yet.</div>
          )}
        </>
      );
    case "Comments":
      return (
        <>
          {v.comments.map((c) => (
            <div
              className="item"
              key={c.id}
              style={{ paddingLeft: c.parent ? 15 : 0 }}
            >
              <b>
                {c.name}
                {c.resolved ? " · Resolved" : ""}
              </b>
              <div className="comment-text">{c.text}</div>
              <small>{new Date(c.created).toLocaleString()}</small>
              {v.role !== "viewer" && (
                <div className="row">
                  <Control data-reply={c.id}>Reply</Control>
                  <Control data-resolve={c.id}>
                    {c.resolved ? "Reopen" : "Resolve"}
                  </Control>
                </div>
              )}
            </div>
          ))}
          {!v.comments.length && <div className="empty">No comments yet.</div>}
          {v.role !== "viewer" && (
            <div className="comment-form">
              <label htmlFor="commentText" id="replyLabel">
                Add comment
              </label>
              <textarea
                id="commentText"
                placeholder="Use @name to mention someone"
              />
              <Control id="sendComment" className="primary full">
                Post comment
              </Control>
            </div>
          )}
        </>
      );
  }
}
