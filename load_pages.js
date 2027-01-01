console.log("loading entries!")

// Screen Management
const SCREEN_STORAGE_KEY = 'currentScreen';
const DEFAULT_SCREEN = 'assignment-tracker';
const SCREENS = ['assignment-tracker', 'levels', 'research-logs'];

function switchScreen(screenName) {
	// Hide all screens
	document.querySelectorAll('.screen').forEach(screen => {
		screen.style.display = 'none';
	});

	// Remove active class from all nav items
	document.querySelectorAll('.nav-item').forEach(item => {
		item.classList.remove('active');
	});

	// Show selected screen
	const targetScreen = document.getElementById(`screen-${screenName}`);
	if (targetScreen) {
		targetScreen.style.display = 'block';
	}

	// Highlight active nav item
	const activeNavItem = document.querySelector(`.nav-item[data-screen="${screenName}"]`);
	if (activeNavItem) {
		activeNavItem.classList.add('active');
	}

	// Save to storage
	if (typeof chrome !== "undefined" && chrome.storage) {
		chrome.storage.local.set({[SCREEN_STORAGE_KEY]: screenName});
	} else {
		localStorage.setItem(SCREEN_STORAGE_KEY, screenName);
	}
}

function getCurrentScreen() {
	const active = document.querySelector('.nav-item.active');
	return active ? active.dataset.screen : DEFAULT_SCREEN;
}

function loadLastScreen() {
	if (typeof chrome !== "undefined" && chrome.storage) {
		chrome.storage.local.get([SCREEN_STORAGE_KEY], (result) => {
			const screenName = result[SCREEN_STORAGE_KEY] || DEFAULT_SCREEN;
			switchScreen(screenName);
		});
	} else {
		const screenName = localStorage.getItem(SCREEN_STORAGE_KEY) || DEFAULT_SCREEN;
		switchScreen(screenName);
	}
}

function initNavigation() {
	document.querySelectorAll('.nav-item').forEach(item => {
		item.addEventListener('click', () => {
			const screenName = item.dataset.screen;
			switchScreen(screenName);
		});
	});

	// Ctrl+Left / Ctrl+Right to navigate between pages
	document.addEventListener('keydown', (e) => {
		if (!e.ctrlKey) return;
		if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;

		// Don't fire if user is typing in an input
		const tag = document.activeElement.tagName;
		if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

		e.preventDefault();
		const current = getCurrentScreen();
		const idx = SCREENS.indexOf(current);
		if (idx === -1) return;

		if (e.key === 'ArrowLeft') {
			const prev = SCREENS[(idx - 1 + SCREENS.length) % SCREENS.length];
			switchScreen(prev);
		} else {
			const next = SCREENS[(idx + 1) % SCREENS.length];
			switchScreen(next);
		}
	});
}


let editor;

document.addEventListener("DOMContentLoaded", () => {
	// Initialize navigation
	initNavigation();
	loadLastScreen();

	// Initialize Assignment Tracker
	const assign_div = document.getElementById("assignments")
	editor = new AssignmentEditor(assign_div, assignments);
	window.editor = editor; // Make globally accessible

	setTimeout(() => {
		editor.selectCell(0,0);
	}, 100);

	// Initialize Goal Tracker (it will pull from assignments)
	const goals_container = document.getElementById("goals-container");
	goalTracker = new GoalTracker(goals_container);
	window.goalTracker = goalTracker; // Make globally accessible

	// Initialize Research Log Editor
	const rl_container = document.getElementById("research-logs-table");
	researchLogEditor = new ResearchLogEditor(rl_container);
	window.researchLogEditor = researchLogEditor; // Make globally accessible
})