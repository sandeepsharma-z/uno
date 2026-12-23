(function () {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => [...document.querySelectorAll(selector)];

  const params = new URLSearchParams(window.location.search);
  const roomCode = (params.get("room") || "A7K9P2").toUpperCase();

  const isGamePage = Boolean($(".unomgb-x-game-shell"));

  const isLobbyPage = Boolean($(".lobby-shell, .lobby-nxt2-page"));

  let pendingWildCardId = null;
  let latestState = null;
  let handViewMode =
    localStorage.getItem("colorClashHandViewMode") === "grid" ? "grid" : "fit";

  function escapeHtml(value) {
    return String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#039;",
        })[char],
    );
  }

  function toast(message, error = false) {
    const box = $("#toast") || $("#lobbyMessage");

    if (!box) return;

    box.textContent = message;
    box.hidden = false;
    box.classList.toggle("error", error);

    if (box.id === "toast") {
      clearTimeout(box._timer);

      box._timer = setTimeout(() => {
        box.hidden = true;
      }, 2600);
    }
  }

  function cardLabel(card) {
    if (!card) return "?";

    if (card.type === "Draw Two") return "+2";
    if (card.type === "Wild Draw Four") return "+4";

    return card.value || card.type || "?";
  }

  function cardClass(card) {
    return `card ${(card?.color || "wild").toLowerCase()}`;
  }

  function cardLabelClass(card) {
    return String(cardLabel(card)).length > 3 ? "long-label" : "short-label";
  }

  function playerById(id) {
    return staticGameState.players.find((player) => player.id === id);
  }

  function viewer() {
    return playerById(staticGameState.viewerId);
  }

  const initialHand = [
    {
      id: "card-1",
      color: "Red",
      type: "Number",
      value: "3",
    },
    {
      id: "card-2",
      color: "Blue",
      type: "Number",
      value: "8",
    },
    {
      id: "card-3",
      color: "Green",
      type: "Skip",
      value: "Skip",
    },
    {
      id: "card-4",
      color: "Yellow",
      type: "Draw Two",
      value: "+2",
    },
    {
      id: "card-5",
      color: "Wild",
      type: "Wild",
      value: "Wild",
    },
    {
      id: "card-6",
      color: "Blue",
      type: "Number",
      value: "2",
    },
    {
      id: "card-7",
      color: "Red",
      type: "Reverse",
      value: "Reverse",
    },
  ];

  const staticGameState = {
    roomCode: "A7K9P2",
    roomName: "Friday Night Game",

    viewerId: 1,
    currentPlayerId: 1,

    status: "playing",

    activeColor: "Red",
    direction: 1,

    penaltyType: null,
    penaltyAmount: 0,

    drawnPlayableCardId: null,
    unoTargetPlayerId: null,

    hostPlayerId: 1,

    players: [
      {
        id: 1,
        name: "Ayush",
        cardCount: 7,
        isConnected: true,
        hasWon: false,
        hasLeft: false,
        isHost: true,
        unoCalled: false,
      },
      {
        id: 2,
        name: "Rahul",
        cardCount: 5,
        isConnected: true,
        hasWon: false,
        hasLeft: false,
        isHost: false,
        unoCalled: false,
      },
      {
        id: 3,
        name: "Aman",
        cardCount: 8,
        isConnected: true,
        hasWon: false,
        hasLeft: false,
        isHost: false,
        unoCalled: false,
      },
      {
        id: 4,
        name: "Priya",
        cardCount: 4,
        isConnected: true,
        hasWon: false,
        hasLeft: false,
        isHost: false,
        unoCalled: false,
      },
    ],

    topCard: {
      id: "top-1",
      color: "Red",
      type: "Number",
      value: "7",
    },

    hand: initialHand.map((card) => ({ ...card })),

    playableCardIds: ["card-1", "card-3", "card-4", "card-5", "card-7"],

    logs: [],

    winner: null,
  };

  function updatePlayableCards() {
    const top = staticGameState.topCard;
    const activeColor = staticGameState.activeColor;

    staticGameState.playableCardIds = staticGameState.hand
      .filter((card) => {
        if (card.type === "Wild" || card.type === "Wild Draw Four") {
          return true;
        }

        if (card.color === activeColor) {
          return true;
        }

        if (
          card.type === top?.type &&
          ["Skip", "Reverse", "Draw Two"].includes(card.type)
        ) {
          return true;
        }

        if (
          card.type === "Number" &&
          top?.type === "Number" &&
          card.value === top.value
        ) {
          return true;
        }

        return false;
      })
      .map((card) => card.id);
  }

  function renderGame(state) {
    if (!state) return;

    latestState = state;

    updatePlayableCards();

    const room = $("#gameRoomCode");
    const title = $("#gameTitle");
    const turnLabel = $("#headerTurnLabel");
    const turnPlayer = $("#headerTurnPlayer");
    const activeColor = $("#activeColorPill");
    const turnPill = $("#turnPill");
    const directionPill = $("#directionPill");
    const penaltyPill = $("#penaltyPill");
    const drawButton = $("#drawButton");
    const catchButton = $("#catchUnoButton");

    if (room) {
      room.textContent = `Room ${state.roomCode}`;
    }

    if (title) {
      title.textContent = state.roomName;
    }

    if (turnLabel) {
      turnLabel.textContent =
        state.currentPlayerId === state.viewerId ? "Your turn" : "Current turn";
    }

    if (turnPlayer) {
      turnPlayer.textContent =
        playerById(state.currentPlayerId)?.name || "Waiting";
    }

    const discard = $("#discardCard");

    if (discard && state.topCard) {
      discard.className = `${cardClass(state.topCard)} display-card`;

      discard.innerHTML = `
    <span class="card-corner card-corner-top">
      ${escapeHtml(cardLabel(state.topCard))}
    </span>

    <strong class="${cardLabelClass(state.topCard)}">
      ${escapeHtml(cardLabel(state.topCard))}
    </strong>

    <span class="card-corner card-corner-bottom">
      ${escapeHtml(cardLabel(state.topCard))}
    </span>
  `;

      discard.dataset.action = state.topCard.type || "";
    }

    if (activeColor) {
      activeColor.textContent = `Active: ${state.activeColor}`;

      activeColor.className = `pill ${String(
        state.activeColor || "wild",
      ).toLowerCase()}`;
    }

    if (turnPill) {
      turnPill.textContent =
        state.currentPlayerId === state.viewerId
          ? "Your turn"
          : `${playerById(state.currentPlayerId)?.name || "Player"} turn`;
    }

    if (directionPill) {
      directionPill.textContent =
        state.direction === 1 ? "Clockwise" : "Counter-clockwise";
    }

    const center = $(".unomgb-x-center-stack");

    if (center) {
      center.classList.remove(
        "turn-red",
        "turn-yellow",
        "turn-green",
        "turn-blue",
      );

      center.classList.add(
        `turn-${String(state.activeColor || "red").toLowerCase()}`,
      );

      center.classList.toggle("direction-clockwise", state.direction === 1);

      center.classList.toggle("direction-counter", state.direction !== 1);
    }

    if (penaltyPill) {
      penaltyPill.hidden = !state.penaltyType;

      penaltyPill.textContent = state.penaltyType
        ? `${state.penaltyType}: +${state.penaltyAmount}`
        : "";
    }

    if (drawButton) {
      drawButton.disabled =
        state.currentPlayerId !== state.viewerId || !viewerIsActive();
    }

    renderOpponents();
    renderHand();
    renderLogs();
    updateUnoButton();

    if (catchButton) {
      catchButton.hidden = !state.unoTargetPlayerId;
    }

    updateWinner();
  }

  function viewerIsActive() {
    const me = viewer();

    return Boolean(
      me && !me.hasWon && !me.hasLeft && staticGameState.status === "playing",
    );
  }

  function renderOpponents() {
    return;
    const wrap = $("#opponents");

    if (!wrap) return;

    wrap.innerHTML = "";

    staticGameState.players
      .filter(
        (player) =>
          player.id !== staticGameState.viewerId &&
          !player.hasLeft &&
          !player.hasWon,
      )
      .forEach((player) => {
        const item = document.createElement("article");

        item.className = `opponent ${
          player.id === staticGameState.currentPlayerId ? "active" : ""
        }`;

        item.dataset.playerId = player.id;
        item.dataset.playerName = player.name;

        item.innerHTML = `
          <div class="opponent-avatar">
            <img
              src="${avatarImage(player)}"
              alt="${escapeHtml(player.name)} avatar"
            >
          </div>

          <div class="opponent-meta">
            <strong>
              ${escapeHtml(player.name)}
            </strong>

            <small>
              ${player.isConnected ? "Online" : "Away"}
              ${player.unoCalled ? " - UNO" : ""}
            </small>
          </div>

          <span class="opponent-count">
            ${player.cardCount}
          </span>

          ${
            staticGameState.hostPlayerId === staticGameState.viewerId
              ? `
                <button
                  type="button"
                  class="remove-player-button opponent-remove-button"
                  data-player-id="${player.id}"
                  data-player-name="${escapeHtml(player.name)}"
                  title="Remove player"
                >
                  &times;
                </button>
              `
              : ""
          }
        `;

        wrap.appendChild(item);
      });
  }

  function renderHand() {
    const hand = $("#playerHand");

    if (!hand) return;

    const me = viewer();

    hand.innerHTML = "";

    hand.style.setProperty(
      "--hand-card-count",
      Math.max(staticGameState.hand.length, 1),
    );

    hand.classList.toggle("hand-fit", handViewMode === "fit");

    hand.classList.toggle("hand-grid", handViewMode === "grid");
    hand.classList.toggle(
      "hand-fit-scroll",
      handViewMode === "fit" && staticGameState.hand.length > 15,
    );

    $(".unomgb-x-hand-zone")?.classList.toggle(
      "active-turn",
      staticGameState.currentPlayerId === staticGameState.viewerId,
    );

    const name = $("#currentUserName");
    const count = $("#handCount");
    const status = $("#handStatus");

    if (name) {
      name.textContent = me ? `- ${me.name}` : "";
    }

    if (count) {
      count.textContent = `${staticGameState.hand.length} card${
        staticGameState.hand.length === 1 ? "" : "s"
      }`;
    }

    if (status) {
      status.hidden = !me?.hasWon;
    }

    const playable = new Set(staticGameState.playableCardIds);

    staticGameState.hand.forEach((card) => {
      const button = document.createElement("button");

      const canPlay = viewerIsActive() && playable.has(card.id);

      button.type = "button";

      button.className = `${cardClass(card)} hand-card ${
        canPlay ? "playable" : "disabled-card"
      }`;

      button.disabled = !canPlay;

      button.dataset.cardId = card.id;

      button.innerHTML = `

    <span class="card-corner card-corner-top">
      ${escapeHtml(cardLabel(card))}
    </span>

    <strong
      class="${cardLabelClass(card)}"
    >
      ${escapeHtml(cardLabel(card))}
    </strong>

    <span class="card-corner card-corner-bottom">
      ${escapeHtml(cardLabel(card))}
    </span>

  `;

      button.addEventListener("click", () => playCard(card));

      hand.appendChild(button);
    });

    updateHandViewToggle();
  }

  function playCard(card) {
    if (!card) return;

    if (!staticGameState.playableCardIds.includes(card.id)) {
      toast("You cannot play this card.");
      return;
    }

    if (card.type === "Wild" || card.type === "Wild Draw Four") {
      pendingWildCardId = card.id;

      const modal = $("#colorModal");

      if (modal) {
        modal.hidden = false;
        modal.removeAttribute("hidden");
      }

      return;
    }

    playCardStatic(card.id);
  }

  function playCardStatic(cardId, chosenColor = null) {
    const index = staticGameState.hand.findIndex((card) => card.id === cardId);

    if (index === -1) return;

    const card = staticGameState.hand[index];

    if (
      (card.type === "Wild" || card.type === "Wild Draw Four") &&
      !chosenColor
    ) {
      return;
    }

    animateCardsBetween($(".unomgb-x-hand-zone"), $("#discardCard"), card, 1);

    staticGameState.hand.splice(index, 1);

    staticGameState.topCard = {
      ...card,
    };

    if (chosenColor) {
      staticGameState.activeColor = chosenColor;

      staticGameState.topCard.color = chosenColor;
    } else if (card.color && card.color !== "Wild") {
      staticGameState.activeColor = card.color;
    }

    /* ---------- Special Cards ---------- */

    if (card.type === "Reverse") {
      staticGameState.direction *= -1;
    }

    if (card.type === "Skip") {
      nextTurn();
    }

    if (card.type === "Draw Two") {
      staticGameState.penaltyType = "Draw Two";

      staticGameState.penaltyAmount = 2;
    } else {
      staticGameState.penaltyType = null;
      staticGameState.penaltyAmount = 0;
    }

    if (card.type === "Wild Draw Four") {
      staticGameState.penaltyType = "Wild Draw Four";

      staticGameState.penaltyAmount = 4;
    }
    const me = viewer();

    if (me) {
      me.cardCount = staticGameState.hand.length;
    }

    addLog(`${me?.name || "Player"} played ${cardLabel(card)}`);

    if (staticGameState.hand.length === 0) {
      finishGame(staticGameState.viewerId);

      return;
    }

    if (card.type !== "Skip") {
      nextTurn();
    }

    pendingWildCardId = null;

    const modal = $("#colorModal");

    if (modal) {
      modal.hidden = true;
      modal.setAttribute("hidden", "hidden");
    }

    renderGame(staticGameState);
  }

  function nextTurn() {
    const activePlayers = staticGameState.players.filter(
      (player) => !player.hasLeft && !player.hasWon,
    );

    if (activePlayers.length < 1) return;

    let index = activePlayers.findIndex(
      (player) => player.id === staticGameState.currentPlayerId,
    );

    index += staticGameState.direction;

    if (index >= activePlayers.length) index = 0;

    if (index < 0) index = activePlayers.length - 1;

    staticGameState.currentPlayerId = activePlayers[index].id;

    staticGameState.drawnPlayableCardId = null;
  }

  function staticEndTurn() {
    if (staticGameState.currentPlayerId !== staticGameState.viewerId) {
      return;
    }

    nextTurn();

    addLog("Turn skipped");

    renderGame(staticGameState);
  }

  function staticDrawCard() {
    if (staticGameState.currentPlayerId !== staticGameState.viewerId) {
      toast("It's not your turn.");
      return;
    }

    const colors = ["Red", "Blue", "Green", "Yellow"];

    const number = Math.floor(Math.random() * 10);

    const card = {
      id: `draw-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      color: colors[Math.floor(Math.random() * colors.length)],
      type: "Number",
      value: String(number),
    };

    animateCardsBetween($("#drawButton"), $("#playerHand"), null, 1);

    staticGameState.hand.push(card);

    const me = viewer();

    if (me) {
      me.cardCount = staticGameState.hand.length;
    }

    staticGameState.drawnPlayableCardId = card.id;

    updatePlayableCards();

    addLog(`${me?.name || "Player"} drew a card`);

    renderGame(staticGameState);
  }

  function updateUnoButton() {
    const button = $("#unoButton");

    if (!button) return;

    const canUse =
      viewerIsActive() &&
      staticGameState.currentPlayerId === staticGameState.viewerId &&
      staticGameState.hand.length <= 2;

    button.disabled = !canUse;
  }

  function staticCallUno() {
    const me = viewer();

    if (!me) return;

    if (staticGameState.hand.length > 2) {
      toast("UNO can be called when you have 2 cards.");
      return;
    }

    me.unoCalled = true;

    toast("UNO!");

    addLog(`${me.name} called UNO`);

    renderGame(staticGameState);
  }

  function staticCatchUno() {
    const target = staticGameState.players.find(
      (player) => player.id === staticGameState.unoTargetPlayerId && !player.unoCalled && player.id !== staticGameState.viewerId,
    );

    if (!target) {
      toast("Nobody to catch.");
      return;
    }

    target.cardCount += 4;
    staticGameState.unoTargetPlayerId = null;

    target.unoCalled = false;

    toast(`${target.name} caught! +4 cards`);

    addLog(`${target.name} was caught`);

    renderGame(staticGameState);
  }

  function staticRemovePlayer(id) {
    const player = playerById(Number(id));

    if (!player) return;

    if (player.id === staticGameState.viewerId) {
      return;
    }

    player.hasLeft = true;
    player.isConnected = false;

    if (staticGameState.currentPlayerId === player.id) {
      nextTurn();
    }

    toast(`${player.name} removed`);

    renderGame(staticGameState);
  }

  function finishGame(playerId) {
    const player = playerById(playerId);

    if (!player) return;

    player.hasWon = true;

    staticGameState.status = "finished";

    staticGameState.winner = {
      winnerPlayerId: playerId,
      ranking: staticGameState.players.map((item) => ({
        name: item.name,
        remainingCards: item.cardCount,
      })),
    };

    renderGame(staticGameState);
  }

  function updateWinner() {
    const modal = $("#winnerModal");

    if (!modal) return;

    if (!staticGameState.winner) {
      modal.hidden = true;
      return;
    }

    const wasHidden = modal.hidden;

    modal.hidden = false;

    const winner = playerById(staticGameState.winner.winnerPlayerId);

    const title = $("#winnerTitle");

    if (title) {
      title.textContent = `${winner?.name || "Player"} wins!`;
    }

    const ranking = $("#rankingList");

    if (ranking) {
      ranking.innerHTML = staticGameState.players
        .map(
          (player, index) => `
              <p>
                <strong>
                  #${index + 1}
                  ${escapeHtml(player.name)}
                </strong>

                <span>
                  ${player.cardCount} cards left
                </span>
              </p>
            `,
        )
        .join("");
    }

    if (wasHidden) {
      launchWinnerConfetti();
    }

    const restart = $("#restartButton");

    if (restart) {
      restart.hidden =
        staticGameState.viewerId !== staticGameState.hostPlayerId;
    }
  }

  function staticRestartGame() {
    staticGameState.status = "playing";

    staticGameState.currentPlayerId = staticGameState.viewerId;

    staticGameState.activeColor = "Red";

    staticGameState.direction = 1;

    staticGameState.penaltyType = null;
    staticGameState.penaltyAmount = 0;

    staticGameState.drawnPlayableCardId = null;

    staticGameState.unoTargetPlayerId = null;

    staticGameState.topCard = {
      id: "top-reset",
      color: "Red",
      type: "Number",
      value: "7",
    };

    staticGameState.hand = initialHand.map((card) => ({ ...card }));

    staticGameState.winner = null;

    staticGameState.players.forEach((player, index) => {
      player.hasWon = false;
      player.hasLeft = false;
      player.isConnected = true;
      player.unoCalled = false;

      player.cardCount =
        index === 0 ? staticGameState.hand.length : [5, 8, 4][index - 1];
    });

    staticGameState.logs = [];

    updatePlayableCards();

    addLog("Game restarted");

    renderGame(staticGameState);

    toast("Game restarted");
  }

  function addLog(message) {
    staticGameState.logs.push({
      text: message,
      createdAt: Date.now(),
    });

    if (staticGameState.logs.length > 20) {
      staticGameState.logs.shift();
    }
  }

  function renderLogs() {
    const list = $("#gameLog");

    if (!list) return;

    list.innerHTML = "";

    staticGameState.logs
      .slice()
      .reverse()
      .slice(0, 12)
      .forEach((log) => {
        const item = document.createElement("li");

        item.textContent = log.text || "";

        list.appendChild(item);
      });
  }

  function updateHandViewToggle() {
    const button = $("#handViewToggle");

    if (!button) return;

    const grid = handViewMode === "grid";

    button.textContent = grid ? "Grid" : "Fit";

    button.setAttribute("aria-pressed", String(grid));
  }

  function toggleHandViewMode() {
    handViewMode = handViewMode === "fit" ? "grid" : "fit";

    localStorage.setItem("colorClashHandViewMode", handViewMode);

    renderHand();
  }

  function avatarImage(player) {
    const seed = `${player.id}:${player.name}`;

    const hue = hashString(seed) % 360;

    const svg = `
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 96 96"
      >
        <defs>
          <linearGradient
            id="g"
            x1="0"
            y1="0"
            x2="1"
            y2="1"
          >
            <stop
              offset="0%"
              stop-color="hsl(${hue} 78% 58%)"
            />
            <stop
              offset="100%"
              stop-color="hsl(${(hue + 100) % 360} 82% 62%)"
            />
          </linearGradient>
        </defs>

        <rect
          width="96"
          height="96"
          rx="48"
          fill="url(#g)"
        />

        <circle
          cx="48"
          cy="36"
          r="17"
          fill="white"
        />

        <path
          d="M19 88c5-22 18-31 29-31s24 9 29 31"
          fill="white"
        />
      </svg>
    `;

    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
  }

  function hashString(text) {
    let hash = 0;

    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0;
    }

    return Math.abs(hash);
  }

  function animateCardsBetween(sourceElement, targetElement, card, count = 1) {
    if (!sourceElement || !targetElement) {
      return;
    }

    const source = sourceElement.getBoundingClientRect();

    const target = targetElement.getBoundingClientRect();

    if (!source.width || !source.height || !target.width || !target.height) {
      return;
    }

    const amount = Math.max(1, Number(count) || 1);

    for (let i = 0; i < amount; i++) {
      setTimeout(() => {
        const width = Math.min(Math.max(source.width * 0.45, 38), 90);

        const height = width * 1.5;

        const startX = source.left + source.width / 2 - width / 2;

        const startY = source.top + source.height / 2 - height / 2;

        const endWidth = Math.min(Math.max(target.width * 0.42, 34), 90);

        const endHeight = endWidth * 1.5;

        const endX = target.left + target.width / 2 - endWidth / 2;

        const endY = target.top + target.height / 2 - endHeight / 2;

        const flying = document.createElement("div");

        flying.className = `${
          card ? cardClass(card) : "card neutral"
        } flying-card`;

        flying.textContent = card ? cardLabel(card) : "";

        flying.style.position = "fixed";

        flying.style.left = `${startX}px`;

        flying.style.top = `${startY}px`;

        flying.style.width = `${width}px`;

        flying.style.height = `${height}px`;

        flying.style.zIndex = "9999";

        document.body.appendChild(flying);

        const animation = flying.animate(
          [
            {
              transform: "translate3d(0,0,0) scale(1) rotate(-7deg)",
              opacity: 0.15,
            },
            {
              transform: "translate3d(0,-20px,0) scale(1.06) rotate(3deg)",
              opacity: 1,
            },
            {
              transform: `translate3d(
                    ${endX - startX}px,
                    ${endY - startY}px,
                    0
                  )
                  scale(
                    ${endWidth / width},
                    ${endHeight / height}
                  )
                  rotate(8deg)`,
              opacity: 0.95,
            },
          ],
          {
            duration: 520,
            easing: "cubic-bezier(.2,.72,.18,1)",
            fill: "forwards",
          },
        );

        animation.onfinish = () => flying.remove();
      }, i * 80);
    }
  }

  $$(".color-choice").forEach((button) => {
    button.addEventListener("click", () => {
      if (!pendingWildCardId) return;

      const color = button.dataset.color;

      if (!color) return;

      playCardStatic(pendingWildCardId, color);

      pendingWildCardId = null;

      const modal = $("#colorModal");

      if (modal) {
        modal.hidden = true;
      }
    });
  });

  $("#drawButton")?.addEventListener("click", staticDrawCard);

  $("#unoButton")?.addEventListener("click", staticCallUno);

  $("#catchUnoButton")?.addEventListener("click", staticCatchUno);

  $("#restartButton")?.addEventListener("click", staticRestartGame);

  $("#handViewToggle")?.addEventListener("click", toggleHandViewMode);

  document.addEventListener("click", (event) => {
    const button = event.target.closest(".remove-player-button");

    if (!button) return;

    const id = Number(button.dataset.playerId);

    const name = button.dataset.playerName || "this player";

    if (window.confirm(`Remove ${name} from this room?`)) {
      staticRemovePlayer(id);
    }
  });

  $("#copyRoomButton")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(staticGameState.roomCode);

      toast("Room ID copied.");
    } catch (error) {
      toast(`Room ID: ${staticGameState.roomCode}`);
    }
  });

  $("#leaveRoomButton")?.addEventListener("click", () => {
    if (!window.confirm("Leave this room?")) {
      return;
    }

    window.location.href = "index.html";
  });

  function renderLobby() {
    const roomTitle = $("#roomTitle");

    const roomCodeText = $("#roomCodeText");

    const startingCards = $("#startingCardsText");

    const playerCount = $("#playerCount");

    const message = $("#lobbyMessage");

    if (roomTitle) {
      roomTitle.textContent = staticGameState.roomName;
    }

    if (roomCodeText) {
      roomCodeText.textContent = staticGameState.roomCode;
    }

    if (startingCards) {
      startingCards.textContent = "7";
    }

    if (playerCount) {
      playerCount.textContent = `${staticGameState.players.length} / 20`;
    }

    if (message) {
      message.textContent = "Start when at least two players are ready.";
    }
  }

  $("#startGameButton")?.addEventListener("click", () => {
    toast("Starting game...");

    setTimeout(() => {
      window.location.href = `index.html?room=${staticGameState.roomCode}`;
    }, 300);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const modal = $("#colorModal");

      if (modal) {
        modal.hidden = true;
      }

      pendingWildCardId = null;
    }

    if (event.key.toLowerCase() === "e") {
      staticEndTurn();
    }
  });

  if (isLobbyPage) {
    renderLobby();
  }

  if (isGamePage) {
    renderGame(staticGameState);
  }

  window.UnoBashStatic = {
    state: staticGameState,
    render: () => renderGame(staticGameState),
    playCard: playCardStatic,
    drawCard: staticDrawCard,
    callUno: staticCallUno,
    catchUno: staticCatchUno,
    nextTurn,
    restart: staticRestartGame,
  };

  function launchWinnerConfetti() {
    const modal = $("#winnerModal");

    if (!modal) return;

    let layer = modal.querySelector(".winner-confetti-layer");

    if (!layer) {
      layer = document.createElement("div");

      layer.className = "winner-confetti-layer";

      modal.prepend(layer);
    }

    layer.innerHTML = "";

    const pieces = 80;

    const confettiColors = [
      "#ff4058",
      "#ffd43b",
      "#35d596",
      "#3d91ff",
      "#18b9d9",
      "#9b6cff",
      "#ffffff",
    ];

    for (let i = 0; i < pieces; i++) {
      const piece = document.createElement("span");

      piece.className = "winner-confetti";

      const startX = Math.random() * 100;

      const endX = startX + (Math.random() * 240 - 120);

      const duration = 2.8 + Math.random() * 2.2;

      const delay = Math.random() * 0.9;

      piece.style.left = `${startX}%`;

      piece.style.background =
        confettiColors[Math.floor(Math.random() * confettiColors.length)];

      piece.style.setProperty("--start-x", "0px");

      piece.style.setProperty("--end-x", `${endX - startX}vw`);

      piece.style.setProperty("--fall-duration", `${duration}s`);

      piece.style.animationDelay = `${delay}s`;

      piece.style.width = `${5 + Math.random() * 5}px`;

      piece.style.height = `${8 + Math.random() * 9}px`;

      piece.style.borderRadius = Math.random() > 0.5 ? "50%" : "2px";

      layer.appendChild(piece);
    }
  }
})();
