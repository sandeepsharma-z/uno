document.addEventListener("DOMContentLoaded", () => {
  const SOUND_KEY = "unobash_sound_enabled";

  const soundBtn = document.getElementById("soundBtn");

  const soundIcon = document.getElementById("soundIcon");

  const soundText = document.getElementById("soundText");

  const bgMusic = document.getElementById("bgMusic");

  let soundEnabled = localStorage.getItem(SOUND_KEY) === "true";

  function updateSoundUI() {
    if (!soundIcon || !soundText) {
      return;
    }

    if (soundEnabled) {
      soundIcon.className = "ph ph-speaker-high";

      soundText.textContent = "Sound On";

      soundBtn?.classList.add("is-playing");
    } else {
      soundIcon.className = "ph ph-speaker-slash";

      soundText.textContent = "Sound Off";

      soundBtn?.classList.remove("is-playing");
    }
  }

  async function applySoundState() {
    updateSoundUI();

    if (!bgMusic) {
      return;
    }

    bgMusic.volume = 0.12;

    if (soundEnabled) {
      try {
        await bgMusic.play();
      } catch (error) {}
    } else {
      bgMusic.pause();
      bgMusic.currentTime = 0;
    }
  }

  soundBtn?.addEventListener("click", async () => {
    soundEnabled = !soundEnabled;

    localStorage.setItem(SOUND_KEY, String(soundEnabled));

    await applySoundState();
  });

  updateSoundUI();

  if (soundEnabled) {
    applySoundState();
  }

  const hero = document.querySelector(".hero");

  if (hero) {
    const cardArt = document.getElementById("cardArt");

    const pointerGlow = document.getElementById("pointerGlow");

    if (
      cardArt &&
      pointerGlow &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      let targetX = 0;
      let targetY = 0;

      let currentX = 0;
      let currentY = 0;

      function animatePointer() {
        currentX += (targetX - currentX) * 0.075;

        currentY += (targetY - currentY) * 0.075;

        cardArt.style.transform = `translate3d(${currentX}px, ${currentY}px, 0)`;

        requestAnimationFrame(animatePointer);
      }

      function updatePointer(x, y) {
        const rect = hero.getBoundingClientRect();

        const nx = (x - rect.left) / rect.width - 0.5;

        const ny = (y - rect.top) / rect.height - 0.5;

        targetX = nx * 28;

        targetY = ny * 20;

        pointerGlow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      }

      window.addEventListener(
        "mousemove",
        (event) => {
          updatePointer(event.clientX, event.clientY);
        },
        {
          passive: true,
        },
      );

      window.addEventListener("mouseleave", () => {
        targetX = 0;
        targetY = 0;
      });

      requestAnimationFrame(animatePointer);
    }
    const createMode = document.getElementById("createMode");

    const joinMode = document.getElementById("joinMode");

    const roomNameBlock = document.getElementById("roomNameBlock");

    const playersBlock = document.getElementById("playersBlock");

    const cardsBlock = document.getElementById("cardsBlock");

    const codeBlock = document.getElementById("codeBlock");

    const formTitle = document.getElementById("formTitle");

    const submitText = document.getElementById("submitText");

    const submitIcon = document.querySelector(".submit-btn .arrow");

    const metaText = document.getElementById("metaText");

    let mode = "create";

    function setMode(nextMode) {
      mode = nextMode;

      const creating = mode === "create";

      createMode?.classList.toggle("active", creating);

      joinMode?.classList.toggle("active", !creating);

      createMode?.setAttribute("aria-selected", String(creating));

      joinMode?.setAttribute("aria-selected", String(!creating));

      roomNameBlock?.classList.toggle("d-none", !creating);

      playersBlock?.classList.toggle("d-none", !creating);

      cardsBlock?.classList.toggle("d-none", !creating);

      codeBlock?.classList.toggle("d-none", creating);

      if (formTitle) {
        formTitle.textContent = creating
          ? "Create a game"
          : "Join your friends";
      }

      if (submitText) {
        submitText.textContent = creating ? "Create Room" : "Join Room";
      }

      if (submitIcon) {
        submitIcon.className = creating
          ? "ph ph-arrow-right arrow"
          : "ph ph-arrow-right arrow";
      }

      if (metaText) {
        metaText.textContent = creating
          ? "Share the room code with friends"
          : "Enter the room code your friend shared";
      }
    }

    createMode?.addEventListener("click", () => {
      setMode("create");
    });

    joinMode?.addEventListener("click", () => {
      setMode("join");
    });

    setMode("create");

    const lobbyForm = document.getElementById("lobbyForm");

    const toast = document.getElementById("toast");

    function showToast(message) {
      if (!toast) {
        return;
      }

      toast.textContent = message;

      toast.classList.add("show");

      clearTimeout(showToast.timer);

      showToast.timer = setTimeout(() => {
        toast.classList.remove("show");
      }, 2300);
    }

    lobbyForm?.addEventListener("submit", (event) => {
      event.preventDefault();

      const nameInput = document.getElementById("name");

      const name = nameInput ? nameInput.value.trim() : "";

      if (!name) {
        showToast("Enter your name first.");

        nameInput?.focus();

        return;
      }

      if (mode === "create") {
        const roomNameInput = document.getElementById("roomName");

        const room = roomNameInput ? roomNameInput.value.trim() : "";

        if (!room) {
          showToast("Give your room a name.");

          roomNameInput?.focus();

          return;
        }

        showToast(`Create request ready for "${room}".`);
      } else {
        const codeInput = document.getElementById("roomCode");

        const code = codeInput ? codeInput.value.trim().toUpperCase() : "";

        if (!code) {
          showToast("Enter the room code.");

          codeInput?.focus();

          return;
        }

        showToast(`Join request ready for ${code}.`);
      }
    });

    const homeRoomCode = document.getElementById("roomCode");

    homeRoomCode?.addEventListener("input", (event) => {
      event.target.value = event.target.value.toUpperCase().replace(/\s+/g, "");
    });
  }

  const lobbyPage = document.querySelector(".lobby-nxt2-page");

  if (lobbyPage) {
    const homeBtn =
      document.getElementById("llbyRromHomeBtn") ||
      lobbyPage.querySelector(".lobby-nxt2-home-btn");

    const copyBtn = document.getElementById("lobbyCopyBtn");

    const miniCopyBtn = document.getElementById("lobbyMiniCopyBtn");

    const inviteBtn = document.getElementById("lobbyInviteBtn");

    const startBtn = document.getElementById("lobbyStartBtn");

    const roomCodeEl = document.getElementById("lobbyRoomCode");

    const pointerGlow = document.getElementById("lobbyPointerGlow");

    const lobbyToast = document.getElementById("lobbyToast");

    function showLobbyToast(message) {
      if (!lobbyToast) {
        return;
      }

      lobbyToast.textContent = message;

      lobbyToast.classList.add("show");

      clearTimeout(showLobbyToast.timer);

      showLobbyToast.timer = setTimeout(() => {
        lobbyToast.classList.remove("show");
      }, 2200);
    }

    homeBtn?.addEventListener("click", () => {
      window.location.href = "index.html";
    });

    async function copyRoomCode() {
      if (!roomCodeEl) {
        return;
      }

      const code = roomCodeEl.textContent.trim();

      if (!code) {
        return;
      }

      try {
        await navigator.clipboard.writeText(code);

        showLobbyToast("Room code copied");
      } catch (error) {
        const textarea = document.createElement("textarea");

        textarea.value = code;

        textarea.style.position = "fixed";

        textarea.style.opacity = "0";

        document.body.appendChild(textarea);

        textarea.select();

        try {
          document.execCommand("copy");

          showLobbyToast("Room code copied");
        } catch (copyError) {
          showLobbyToast(`Room code: ${code}`);
        }

        textarea.remove();
      }
    }

    copyBtn?.addEventListener("click", copyRoomCode);

    miniCopyBtn?.addEventListener("click", copyRoomCode);

    inviteBtn?.addEventListener("click", async () => {
      const inviteUrl = window.location.href;

      try {
        await navigator.clipboard.writeText(inviteUrl);

        showLobbyToast("Invite link copied");
      } catch (error) {
        showLobbyToast("Unable to copy invite link");
      }
    });

    startBtn?.addEventListener("click", () => {
      showLobbyToast("Start Game clicked");
    });

    if (
      pointerGlow &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      let targetX = window.innerWidth / 2;

      let targetY = window.innerHeight / 2;

      let currentX = targetX;

      let currentY = targetY;

      function animateLobbyGlow() {
        currentX += (targetX - currentX) * 0.06;

        currentY += (targetY - currentY) * 0.06;

        pointerGlow.style.transform = `translate3d(${currentX}px, ${currentY}px, 0) translate(-50%, -50%)`;

        requestAnimationFrame(animateLobbyGlow);
      }

      window.addEventListener(
        "mousemove",
        (event) => {
          targetX = event.clientX;

          targetY = event.clientY;
        },
        {
          passive: true,
        },
      );

      window.addEventListener("mouseleave", () => {
        targetX = window.innerWidth / 2;

        targetY = window.innerHeight / 2;
      });

      animateLobbyGlow();
    }
  }
});
