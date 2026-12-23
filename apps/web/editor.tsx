import { Control, Dialog, Panel } from "./controls";
export function Editor() {
  return (
    <div id="app">
      <header className="top">
        <Control className="brand" id="home" title="Boards">
          <span className="mark">
            <i></i>
            <i></i>
            <i></i>
          </span>
          <strong>
            mirro<span className="dot">.</span>
          </strong>
        </Control>
        <div className="sep"></div>
        <Control id="boardTitle" className="board-title">
          Sprint 24 Retro <span className="chev">⌄</span>
        </Control>
        <span className="save" id="status" role="status">
          <span className="syncDot"></span> Connecting
        </span>
        <div className="spacer"></div>
        <div id="avatars" className="avatars"></div>
        <Control
          className="icon-btn"
          id="notify"
          title="Notifications"
          data-icon="bell"
        ></Control>
        <Control
          className="icon-btn"
          id="history"
          title="Version history"
          data-icon="history"
        ></Control>
        <Control className="primary" id="share" data-icon="users">
          Share
        </Control>
        <Control className="user-avatar" id="profile">
          H
        </Control>
      </header>
      <main id="scene">
        <div id="grid"></div>
        <div id="world">
          <svg
            id="edges"
            xmlns="http://www.w3.org/2000/svg"
            style={{
              position: "absolute",
              overflow: "visible",
              pointerEvents: "none",
            }}
          >
            <defs>
              <marker
                id="arrow"
                markerWidth="8"
                markerHeight="8"
                refX="6"
                refY="3"
                orient="auto"
              >
                <path
                  d="M0,0 L6,3 L0,6"
                  fill="none"
                  stroke="#66738d"
                  strokeWidth="1.5"
                />
              </marker>
            </defs>
          </svg>
          <div id="paint"></div>
          <div id="objects"></div>
          <div id="cursors"></div>
        </div>
        <div className="toolbar" id="toolbar">
          <Control
            data-tool="select"
            data-icon="cursor"
            title="Select (V)"
          ></Control>
          <Control data-tool="pan" data-icon="hand" title="Pan (H)"></Control>
          <div className="toolsep"></div>
          <Control
            data-tool="sticky"
            data-icon="sticky"
            title="Sticky note (N)"
          ></Control>
          <Control
            data-tool="rect"
            data-icon="rect"
            title="Rectangle (R)"
          ></Control>
          <Control
            data-tool="ellipse"
            data-icon="circle"
            title="Ellipse (O)"
          ></Control>
          <Control data-tool="text" data-icon="text" title="Text (T)"></Control>
          <Control
            data-tool="connector"
            data-icon="arrow"
            title="Connector (C)"
          ></Control>
          <Control
            data-tool="frame"
            data-icon="frame"
            title="Frame (F)"
          ></Control>
          <div className="toolsep"></div>
          <Control
            data-tool="comment"
            data-icon="comment"
            title="Comment"
          ></Control>
          <Control
            id="voice"
            data-icon="mic"
            title="Voice to sticky — speak one idea to create a shared note"
          ></Control>
          <Control id="more" data-icon="more" title="More tools"></Control>
        </div>
        <div className="board-tag">
          <span className="liveDot"></span>
          <span id="roleLabel">Owner</span> access ·{" "}
          <span id="objectCount">0</span> objects
        </div>
        <div id="selectionBar" className="selection-bar hidden">
          <Control data-icon="palette" id="color" title="Change fill"></Control>
          <Control data-icon="copy" id="duplicate" title="Duplicate"></Control>
          <Control
            data-icon="comment"
            id="commentSelect"
            title="Comment"
          ></Control>
          <Control
            data-icon="trash"
            id="deleteSelected"
            title="Delete"
          ></Control>
        </div>
        <div className="bottom-left">
          <Control id="undo" data-icon="undo" title="Undo (Ctrl+Z)"></Control>
          <Control
            id="redo"
            data-icon="redo"
            title="Redo (Ctrl+Shift+Z)"
          ></Control>
          <div className="toolsep"></div>
          <Control id="export" data-icon="download" title="Export"></Control>
        </div>
        <div className="bottom-right">
          <Control id="minus" title="Zoom out">
            −
          </Control>
          <Control id="zoom" title="Fit board">
            100%
          </Control>
          <Control id="plus" title="Zoom in">
            +
          </Control>
          <div className="toolsep"></div>
          <Control id="fit" data-icon="expand" title="Fit board"></Control>
          <Control
            id="help"
            data-icon="help"
            title="Board guide & shortcuts"
          ></Control>
        </div>
        <aside id="assistant" className="panel">
          <div className="panel-head">
            <div className="ai-icon" data-icon="sparkles"></div>
            <div>
              <h2>AI Facilitator</h2>
              <div className="muted">Work with your board</div>
            </div>
            <Control
              id="closePanel"
              className="icon-btn"
              data-icon="x"
              title="Close"
            ></Control>
          </div>
          <div className="panel-content">
            <div className="eyebrow">QUICK ACTIONS</div>
            <Control className="ai-option" data-ai="cluster">
              <span className="ai-tile purple" data-icon="layers"></span>
              <span>
                <b>Cluster stickies</b>
                <small>Group all notes by theme</small>
              </span>
              <span className="option-arrow">›</span>
            </Control>
            <Control className="ai-option" data-ai="diagram">
              <span className="ai-tile blue" data-icon="diagram"></span>
              <span>
                <b>Text to diagram</b>
                <small>
                  Describe a flow to create editable shapes and arrows
                </small>
              </span>
              <span className="option-arrow">›</span>
            </Control>
            <Control className="ai-option" data-ai="summary">
              <span className="ai-tile green" data-icon="list"></span>
              <span>
                <b>Summarize board</b>
                <small>Add a recap with decisions and next steps</small>
              </span>
              <span className="option-arrow">›</span>
            </Control>
            <Control className="ai-option" data-ai="critique">
              <span className="ai-tile orange" data-icon="comment"></span>
              <span>
                <b>Critique design</b>
                <small>Post review comments on diagram shapes</small>
              </span>
              <span className="option-arrow">›</span>
            </Control>
            <div className="prompt-area" id="promptArea">
              <label htmlFor="prompt">Diagram prompt</label>
              <textarea
                id="prompt"
                placeholder="e.g. Draw the architecture of a URL shortener"
              ></textarea>
              <Control
                id="generate"
                className="primary full"
                data-icon="sparkles"
              >
                Generate diagram
              </Control>
            </div>
            <div id="aiResult" className="hidden result">
              <div id="progressText" role="status"></div>
              <progress id="progress" max="100" value="0"></progress>
              <p id="resultText"></p>
              <div id="reviewLinks"></div>
            </div>
            <div className="ai-foot">
              Everyone sees the results. Undo reverses canvas edits. Review
              comments stay in their threads.
            </div>
          </div>
        </aside>
        <Control
          id="openPanel"
          className="assistant-fab hidden"
          data-icon="sparkles"
        >
          Facilitator
        </Control>
        <div id="sidePanel" className="panel hidden">
          <div className="panel-head">
            <div>
              <h2 id="sideTitle"></h2>
              <span id="sideSub" className="muted"></span>
            </div>
            <Control
              id="sideClose"
              aria-label="Close panel"
              className="icon-btn"
              data-icon="x"
            ></Control>
          </div>
          <div className="panel-content" id="sideContent">
            <Panel />
          </div>
        </div>
      </main>
      <div id="toast" role="status" className="toast hidden"></div>
      <div
        id="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modalTitle"
        className="modal-overlay hidden"
      >
        <div className="modal">
          <div className="modal-head">
            <h2 id="modalTitle"></h2>
            <Control
              className="icon-btn"
              id="modalClose"
              aria-label="Close dialog"
              data-icon="x"
            ></Control>
          </div>
          <div id="modalBody">
            <Dialog />
          </div>
        </div>
      </div>
    </div>
  );
}
