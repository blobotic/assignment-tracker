// Skills/Levels System - Now pulls from assignments data

// Color palette for selection
const COLOR_PALETTE = [
	"#4CAF50", "#2196F3", "#FF9800", "#E91E63", 
	"#9C27B0", "#00BCD4", "#FF5722", "#795548",
	"#607D8B", "#3F51B5", "#CDDC39", "#FFC107"
];

// Store custom colors per class
let classColors = {};

class GoalTracker {
	constructor(container) {
		this.container = container;
		this.init();
	}

	init() {
		// Load custom colors from storage
		if (typeof chrome !== "undefined" && chrome.storage) {
			chrome.storage.local.get(["classColors"], (result) => {
				if (result.classColors) {
					classColors = result.classColors;
				}
				console.log("GoalTracker initialized with shared assignment data.");
				this.render();
			});
		} else {
			console.log("GoalTracker initialized with shared assignment data.");
			this.render();
		}
	}

	render() {
		this.container.innerHTML = "";
		
		// Group assignments by class
		const classesByOrder = this.groupAssignmentsByClass();
		
		// Create a card for each class that has assignments
		classesByOrder.forEach(className => {
			const classAssignments = this.getAssignmentsForClass(className);
			if (classAssignments.length > 0) {
				const goalCard = this.createGoalCard(className, classAssignments);
				this.container.appendChild(goalCard);
			}
		});
	}

	groupAssignmentsByClass() {
		// Get all unique classes from assignments
		const allClasses = new Set();
		assignments.forEach(assignment => {
			allClasses.add(assignment.Class);
		});

		// Create ordered list: first use classOrder, then add any new classes
		const orderedClasses = [];
		
		// Add classes in the saved order
		classOrder.forEach(className => {
			if (allClasses.has(className)) {
				orderedClasses.push(className);
				allClasses.delete(className);
			}
		});
		
		// Add any new classes not in the order
		allClasses.forEach(className => {
			orderedClasses.push(className);
			classOrder.push(className); // Add to order for future
		});
		
		// Save updated order if new classes were added
		if (allClasses.size > 0) {
			this.saveClassOrder();
		}
		
		return orderedClasses;
	}

	getAssignmentsForClass(className) {
		return assignments.filter(assignment => assignment.Class === className);
	}

	createGoalCard(className, classAssignments) {
		const card = document.createElement("div");
		card.className = "goal-card";
		card.draggable = true;
		card.dataset.className = className;
		
		// Generate a color for this class (deterministic based on class name)
		const color = this.getColorForClass(className);
		card.style.borderColor = color;
        card.style.backgroundColor = this.lightenColor(color, 0.7);

		// Add drag event listeners
		card.addEventListener('dragstart', (e) => this.handleDragStart(e));
		card.addEventListener('dr   agend', (e) => this.handleDragEnd(e));
		card.addEventListener('dragover', (e) => this.handleDragOver(e));
		card.addEventListener('drop', (e) => this.handleDrop(e));
		card.addEventListener('dragleave', (e) => this.handleDragLeave(e));

		// Header with class name and progress bar
		const header = document.createElement("div");
		header.className = "goal-header";
		
		const nameDiv = document.createElement("div");
		nameDiv.className = "goal-name";
		
		// Color picker circle
		const colorCircle = document.createElement("div");
		colorCircle.className = "color-picker-circle";
		colorCircle.style.backgroundColor = color;
		colorCircle.title = "Change color";
		colorCircle.addEventListener("click", (e) => {
			e.stopPropagation();
			this.showColorPicker(className, colorCircle, card);
		});
		
		nameDiv.appendChild(colorCircle);

        // Class name
        nameDiv.appendChild(document.createTextNode(className));

		// Progress bar based on completed assignments
		const progressContainer = document.createElement("div");
		progressContainer.className = "goal-progress-container";
        
        // const totalAssignments = classAssignments.length;
	    // const completedAssignments = classAssignments.filter(a => a.Status === "Done").length;

        const allClassAssignments = this.getAllAssignmentsForClass(className); // Include completed
        const totalAssignments = allClassAssignments.length;
        const completedAssignments = allClassAssignments.filter(a => a.Status === "Done").length;

        const progressPercent = totalAssignments > 0 ? Math.min((completedAssignments / totalAssignments) * 100, 100) : 0;
		progressContainer.innerHTML = `
			<div class="goal-progress-bar" style="width: ${progressPercent}%; background-color: ${color}"></div>
			<div class="goal-progress-text">${completedAssignments} / ${totalAssignments}</div>
		`;
		
		header.appendChild(nameDiv);
		header.appendChild(progressContainer);

		// Content area (heatmap on left, tasks on right)
		const content = document.createElement("div");
		content.className = "goal-content";

		// Heatmap section
		const heatmapSection = document.createElement("div");
		heatmapSection.className = "goal-heatmap";
		// heatmapSection.innerHTML = `<div class="heatmap-title">Activity</div>`;
		const heatmap = this.createHeatmap(className, color);
		heatmapSection.appendChild(heatmap);

		// Tasks section
		const tasksSection = document.createElement("div");
		tasksSection.className = "goal-tasks";
		
		const tasksHeader = document.createElement("div");
		tasksHeader.className = "tasks-header";
		// tasksHeader.innerHTML = `<div class="tasks-title">Assignments</div>`;
		
		tasksSection.appendChild(tasksHeader);
		
		const tasksList = document.createElement("div");
		tasksList.className = "tasks-list";
		
		// Sort assignments by date
		const sortedAssignments = [...classAssignments].sort((a, b) => {
			return new Date(a.Date) - new Date(b.Date);
		});
		
		sortedAssignments.forEach(assignment => {
			const taskItem = this.createTaskItem(assignment, color);
			tasksList.appendChild(taskItem);
		});
		
		tasksSection.appendChild(tasksList);

		content.appendChild(heatmapSection);
		content.appendChild(tasksSection);

		card.appendChild(header);
		card.appendChild(content);

		return card;
	}

	createHeatmap(className, color) {
		const heatmap = document.createElement("div");
		heatmap.className = "heatmap-grid";
		
		// Generate last 84 days of data
		const today = new Date();
		today.setHours(0, 0, 0, 0); // Reset to start of day
		const days = 126;
		
		// Count assignments completed per day for this class
		const heatmapData = {};
		
		// Access completed_data from the editor
        const completedAssignments = window.editor ? window.editor.completed_data : [];
        const allAssignments = [...assignments, ...completedAssignments];        console.log("completedAssignments is", allAssignments);
		
		console.log(`Heatmap for ${className}:`, allAssignments);
		
		// Look through completed assignments for this class
		allAssignments.forEach(assignment => {
			console.log(`Checking assignment:`, assignment.Class, assignment.Status, assignment.completedAt);
			if (assignment.Class === className && assignment.Status === "Done" && assignment.completedAt) {
				// Parse the completion date (not the due date!)
				const completionDate = new Date(assignment.completedAt);
				completionDate.setHours(0, 0, 0, 0); // Reset to start of day
				const dateStr = completionDate.toISOString().split('T')[0];
				
				console.log(`Found completed assignment for ${className} on ${dateStr}`);
				
				// Only count if within our 84 day window
				const daysDiff = Math.floor((today - completionDate) / (1000 * 60 * 60 * 24));
				if (daysDiff >= 0 && daysDiff < days) {
					heatmapData[dateStr] = (heatmapData[dateStr] || 0) + 1;
					console.log(`Added to heatmap: ${dateStr} count:`, heatmapData[dateStr]);
				}
			}
		});
		
		console.log(`Final heatmapData for ${className}:`, heatmapData);
		
		for (let i = days - 1; i >= 0; i--) {
			const date = new Date(today);
			date.setDate(date.getDate() - i);
			const dateStr = date.toISOString().split('T')[0];
			
			const cell = document.createElement("div");
			cell.className = "heatmap-cell";
			
			const count = heatmapData[dateStr] || 0;
			cell.title = `${dateStr}: ${count} completed`;
			
			if (count > 0) {
				const intensity = Math.min(count / 3, 1); // Normalize: 3+ assignments = full intensity
				cell.style.backgroundColor = this.getHeatmapColor(color, intensity);
			}
			
			heatmap.appendChild(cell);
		}
		
		return heatmap;
	}

	getHeatmapColor(baseColor, intensity) {
		// Convert hex to RGB and adjust opacity/intensity
		const hex = baseColor.replace('#', '');
		const r = parseInt(hex.substr(0, 2), 16);
		const g = parseInt(hex.substr(2, 2), 16);
		const b = parseInt(hex.substr(4, 2), 16);
		return `rgba(${r}, ${g}, ${b}, ${intensity * 0.8 + 0.2})`;
	}

	createTaskItem(assignment, color) {
		const taskDiv = document.createElement("div");
		taskDiv.className = "task-item" + (assignment.Status === "Done" ? " completed" : "");
		
		const checkbox = document.createElement("input");
		checkbox.type = "checkbox";
		checkbox.checked = assignment.Status === "Done";
		checkbox.className = "task-checkbox";
		checkbox.addEventListener("change", () => {
			this.toggleAssignment(assignment);
		});
		
		const taskName = document.createElement("span");
		taskName.className = "task-name";
		taskName.textContent = assignment.Assignment;
		
		const taskDate = document.createElement("span");
		taskDate.className = "task-xp";
		const date = new Date(assignment.Date);
		taskDate.textContent = date.toLocaleDateString('en-US', {month: 'short', day: 'numeric'});
		taskDate.style.color = color;
		
		taskDiv.appendChild(checkbox);
		taskDiv.appendChild(taskName);
		taskDiv.appendChild(taskDate);
		
		return taskDiv;
	}

	toggleAssignment(assignment) {
		// Toggle between Done and Not Started
		if (assignment.Status === "Done") {
			assignment.Status = "Not Started";
			assignment.completedAt = null; // Clear completion timestamp
		} else {
			assignment.Status = "Done";
			assignment.completedAt = new Date().toISOString(); // Save when it was completed
		}
		
		// Save to storage (this will also update the assignment tracker)
		this.saveAssignments();
		this.render();
		
		// Update the assignment tracker if it exists
		if (window.editor) {
			window.editor.data = assignments;
			window.editor.renderAssignments();
		}
	}

	saveAssignments() {
		if (typeof chrome !== "undefined" && chrome.storage) {
			chrome.storage.local.set({
				"assignments": assignments,
				"classOrder": classOrder
			}, () => {
				console.log("Assignments saved from GoalTracker.");
			});
		} else {
			console.log("Chrome storage not available, could not save.");
		}
	}

	saveClassOrder() {
		if (typeof chrome !== "undefined" && chrome.storage) {
			chrome.storage.local.set({"classOrder": classOrder}, () => {
				console.log("Class order saved.");
			});
		}
	}

	getColorForClass(className) {
		// Check if custom color is set
		if (classColors[className]) {
			return classColors[className];
		}
		
		// Generate a consistent color based on class name
		const colors = COLOR_PALETTE;
		
		let hash = 0;
		for (let i = 0; i < className.length; i++) {
			hash = className.charCodeAt(i) + ((hash << 5) - hash);
		}
		
		return colors[Math.abs(hash) % colors.length];
	}

	showColorPicker(className, circleElement, cardElement) {
		// Remove any existing color picker
		const existingPicker = document.querySelector('.color-picker-popup');
		if (existingPicker) {
			existingPicker.remove();
		}

		// Create color picker popup
		const popup = document.createElement("div");
		popup.className = "color-picker-popup";
		
		// Create color grid
		const grid = document.createElement("div");
		grid.className = "color-picker-grid";
		
		COLOR_PALETTE.forEach(color => {
			const colorOption = document.createElement("div");
			colorOption.className = "color-option";
			colorOption.style.backgroundColor = color;
			
			// Highlight current color
			if (color === this.getColorForClass(className)) {
				colorOption.classList.add("selected");
			}
			
			colorOption.addEventListener("click", () => {
				classColors[className] = color;
				this.saveClassColors();
				this.render();
				popup.remove();
			});
			
			grid.appendChild(colorOption);
		});
		
		popup.appendChild(grid);
		
		// Position popup near the circle
		const rect = circleElement.getBoundingClientRect();
		popup.style.position = "fixed";
		popup.style.top = `${rect.bottom + 5}px`;
		popup.style.left = `${rect.left}px`;
		
		// Add to document
		document.body.appendChild(popup);
		
		// Close on click outside
		setTimeout(() => {
			const closeHandler = (e) => {
				if (!popup.contains(e.target) && e.target !== circleElement) {
					popup.remove();
					document.removeEventListener("click", closeHandler);
				}
			};
			document.addEventListener("click", closeHandler);
		}, 0);
	}

	saveClassColors() {
		if (typeof chrome !== "undefined" && chrome.storage) {
			chrome.storage.local.set({"classColors": classColors}, () => {
				console.log("Class colors saved.");
			});
		}
	}

	// Drag and Drop handlers
	handleDragStart(e) {
		const card = e.target.closest('.goal-card');
		card.classList.add('dragging');
		e.dataTransfer.effectAllowed = 'move';
		e.dataTransfer.setData('text/plain', card.dataset.className);
	}

	handleDragEnd(e) {
		const card = e.target.closest('.goal-card');
		card.classList.remove('dragging');
		
		// Remove drag-over class from all cards
		document.querySelectorAll('.goal-card').forEach(c => {
			c.classList.remove('drag-over');
		});
	}

	handleDragOver(e) {
		e.preventDefault();
		const card = e.target.closest('.goal-card');
		if (card && !card.classList.contains('dragging')) {
			card.classList.add('drag-over');
		}
		e.dataTransfer.dropEffect = 'move';
	}

	handleDragLeave(e) {
		const card = e.target.closest('.goal-card');
		if (card) {
			card.classList.remove('drag-over');
		}
	}

	handleDrop(e) {
		e.preventDefault();
		const draggedClassName = e.dataTransfer.getData('text/plain');
		const targetCard = e.target.closest('.goal-card');
		
		if (targetCard && targetCard.dataset.className !== draggedClassName) {
			const targetClassName = targetCard.dataset.className;
			
			// Find indices in classOrder
			const draggedIndex = classOrder.indexOf(draggedClassName);
			const targetIndex = classOrder.indexOf(targetClassName);
			
			// Reorder classOrder array
			if (draggedIndex !== -1 && targetIndex !== -1) {
				classOrder.splice(draggedIndex, 1);
				const newTargetIndex = classOrder.indexOf(targetClassName);
				classOrder.splice(newTargetIndex, 0, draggedClassName);
				
				// Save and re-render
				this.saveClassOrder();
				this.render();
			}
		}
		
		targetCard.classList.remove('drag-over');
	}

    getAllAssignmentsForClass(className) {
        // Get both active and completed assignments for this class
        const activeAssignments = assignments.filter(assignment => assignment.Class === className);
        const completedAssignments = window.editor ? window.editor.completed_data.filter(assignment => assignment.Class === className) : [];
        return [...activeAssignments, ...completedAssignments];
    }

lightenColor(color, amount = 0.8) {
    // Convert hex to RGB
    const hex = color.replace('#', '');
    const r = parseInt(hex.substr(0, 2), 16);
    const g = parseInt(hex.substr(2, 2), 16);
    const b = parseInt(hex.substr(4, 2), 16);
    
    // Convert RGB to HSL
    const rNorm = r / 255;
    const gNorm = g / 255;
    const bNorm = b / 255;
    
    const max = Math.max(rNorm, gNorm, bNorm);
    const min = Math.min(rNorm, gNorm, bNorm);
    let h, s, l = (max + min) / 2;
    
    if (max === min) {
        h = s = 0;
    } else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        
        switch (max) {
            case rNorm: h = ((gNorm - bNorm) / d + (gNorm < bNorm ? 6 : 0)) / 6; break;
            case gNorm: h = ((bNorm - rNorm) / d + 2) / 6; break;
            case bNorm: h = ((rNorm - gNorm) / d + 4) / 6; break;
        }
    }
    
    // Increase lightness
    l = Math.min(1, l + (1 - l) * amount);
    
    // Optionally reduce saturation for more pastel look
    // s = s * 0.7;
    
    // Convert back to RGB
    const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1/6) return p + (q - p) * 6 * t;
        if (t < 1/2) return q;
        if (t < 2/3) return p + (q - p) * (2/3 - t) * 6;
        return p;
    };
    
    let rOut, gOut, bOut;
    if (s === 0) {
        rOut = gOut = bOut = l;
    } else {
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        rOut = hue2rgb(p, q, h + 1/3);
        gOut = hue2rgb(p, q, h);
        bOut = hue2rgb(p, q, h - 1/3);
    }
    
    return `rgb(${Math.round(rOut * 255)}, ${Math.round(gOut * 255)}, ${Math.round(bOut * 255)})`;
}
}

let goalTracker;