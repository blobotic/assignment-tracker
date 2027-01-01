// Shared data structure between Assignment Tracker and Skills
let assignments = [
	{
		"Date": "2025/03/12", 
		"Class": "10707", 
		"Assignment": "Midway Project Proposal", 
		"Status": "Not Started"
	}, {
		"Date": "2025/03/12", 
		"Class": "10707", 
		"Assignment": "Midway Project Proposal", 
		"Status": "In Progress"
	}, {
		"Date": "2025/03/12", 
		"Class": "10707", 
		"Assignment": "Midway Project Proposal", 
		"Status": "Done"
	}
]

// Track the order of class boxes on the skills screen
let classOrder = [];

const statusOptions = ["Not Started", "In Progress", "Done", "Quiz/Exam"];


console.log(assignments)

function formatDate(str) {
	const date = new Date(str);
	const formattedDate = date.toLocaleDateString('en-US', {
	  weekday: 'short',
	  month: 'short',
	  day: 'numeric',
	  year: 'numeric'
	});
	return formattedDate
}

function getStatusClass(str) {
	return str.replaceAll(" ", "").replaceAll("/", "").toLowerCase()
}

function isPrintableCharacter(event) {
  // Skip if modifier keys are pressed
  if (event.ctrlKey || event.altKey || event.metaKey) {
    return false;
  }

  // Get the key or character
  const key = event.key;
  
  // Check if it's a single character (printable)
  // This excludes special keys like 'Enter', 'Backspace', 'ArrowUp', etc.
  return key.length === 1;
}

function is_todo(assmt, curDate) {
	const date = new Date(assmt.Date);
	if ((assmt.Status != "Done") || (date - curDate > 0))  return 0;
	else return 1;
}


class AssignmentEditor {
	constructor(container, data) {
		this.container = container;
		this.data = data;
		this.completed_data = [];
		this.rows = data.length;
		this.columns = ["Date", "Class", "Assignment", "Status", "Days Left"];
		this.columnClasses = ["date", "class", "name", "status", "rem"];
		this.currentCell = {row: 0, col: 0};
		this.editing = false;
		this.init();
	}

	init() {
		if (typeof chrome !== "undefined" && chrome.storage) {
    		chrome.storage.local.get(["assignments", "classOrder"], (result) => {
				if (result.assignments && result.assignments.length > 0) {
					this.data = result.assignments;
					assignments = result.assignments; // Update shared data
				}
				if (result.classOrder && result.classOrder.length > 0) {
					classOrder = result.classOrder;
				}
				chrome.storage.local.get(["completed"], (result2) => {
					if (result.assignments && result.assignments.length > 0) {
						this.completed_data = result2.completed;
					}

					this.update_data(); 			
					this.rows = this.data.length;
					console.log("Loaded assignments from storage.")
					this.renderAssignments();
					this.addEventListeners();
					this.selectCell(0,0);   

				})

    		})
    	}
    	else {
    		console.log("Chrome storage not available, using default data.")
			this.renderAssignments();
			this.addEventListeners();
			this.selectCell(0,0);
    	}
	}

	update_data() {
		const all_assignments = this.data.concat(this.completed_data);

		const sortedAssignments = all_assignments.sort((a, b) => {
		    const dateA = new Date(a.Date);
		    const dateB = new Date(b.Date);
		    return dateA - dateB;
		});


		const curDate = new Date();
		const arrs = sortedAssignments.reduce((res, el) => {
			res[is_todo(el, curDate)].push(el);
			return res;
		}, [[], []]);

		const todo = arrs[0]
		const done = arrs[1]

		console.log(todo)
		console.log(done)
		this.data = todo
		this.completed_data = done
	}

	renderAssignments() {
		this.container.innerHTML = "";
		this.update_data();
		// const sortedAssignments = [...this.data].sort((a, b) => {
		//     const dateA = new Date(a.Date);
		//     const dateB = new Date(b.Date);
		//     return dateA - dateB;
		// });

		// this.data = sortedAssignments;

		let foundNext = false;
		let foundNextWeek = false;

		this.data.forEach((item, rowIndex) => {
			const newDiv = document.createElement("div");
            newDiv.className = "entry-row";
            newDiv.dataset.row = rowIndex;

            // Add fields
			const dateDiv = document.createElement("div")
			dateDiv.className = "date cell"
			dateDiv.textContent = formatDate(item["Date"])
			dateDiv.dataset.row = rowIndex;
			dateDiv.dataset.col = 0;
			const classDiv = document.createElement("div")
			classDiv.className = "class cell"
			classDiv.textContent = item["Class"]
			classDiv.dataset.row = rowIndex;
			classDiv.dataset.col = 1;
			const assignDiv = document.createElement("div")
			assignDiv.className = "name cell"
			assignDiv.textContent = item["Assignment"]
			assignDiv.dataset.row = rowIndex;
			assignDiv.dataset.col = 2;
			const statusDiv = document.createElement("div")
			statusDiv.className = "status cell " + getStatusClass(item["Status"])
			statusDiv.textContent = item["Status"]
			statusDiv.dataset.row = rowIndex;
			statusDiv.dataset.col = 3;

			const remDiv = document.createElement("div")
			remDiv.className = "rem cell"
			remDiv.dataset.row = rowIndex;
			remDiv.dataset.col = 4;

			const itemDate = new Date(item["Date"]);
			const today = new Date();
			today.setDate(today.getDate() - 1); 
			if (!foundNext && itemDate >= today) {
				foundNext = true;
				console.log("hi")
				remDiv.textContent = "YOU ARE HERE"
			}
			else {
				today.setDate(today.getDate() + 7)
				if (!foundNextWeek && itemDate >= today) {
					foundNextWeek = true;
					remDiv.textContent = "ONE WEEK FROM NOW"
				}
			}


			// Add to newDiv
			// newDiv.textContent = JSON.stringify(item)
			newDiv.appendChild(dateDiv)
			newDiv.appendChild(classDiv)
			newDiv.appendChild(assignDiv)
			newDiv.appendChild(statusDiv)
			newDiv.appendChild(remDiv)


			// Add to assign_div
			this.container.appendChild(newDiv)
		})
		
		// Update goal tracker if it exists
		if (window.goalTracker) {
			window.goalTracker.render();
		}
	}

	addEventListeners() {
		document.addEventListener("keydown", this.handleKeyDown.bind(this));

		this.container.addEventListener("click", (e) => {
			const cell = e.target.closest(".cell");
			if (cell) {
				const row = parseInt(cell.dataset.row);
				const col = parseInt(cell.dataset.col);
				this.selectCell(row, col);
			}
		});
	}

	handleKeyDown(e) {
		if (this.editing) {
			this.handleEditingKeyDown(e);
			return;
		}

		switch (e.key) {
	        case 'ArrowUp':
	            e.preventDefault();
	            this.moveSelection(this.currentCell.row - 1, this.currentCell.col);
	            break;
	        case 'ArrowDown':
	            e.preventDefault();
	            this.moveSelection(this.currentCell.row + 1, this.currentCell.col);
	            break;
	        case 'ArrowLeft':
	            e.preventDefault();
	            this.moveSelection(this.currentCell.row, this.currentCell.col - 1);
	            break;
	        case 'ArrowRight':
	            e.preventDefault();
	            this.moveSelection(this.currentCell.row, this.currentCell.col + 1);
	            break;
	        case 'Tab':
	            e.preventDefault();
	            if (e.shiftKey) {
	                this.moveSelection(this.currentCell.row, this.currentCell.col - 1);
	            } else {
	                this.moveSelection(this.currentCell.row, this.currentCell.col + 1);
	            }
	            break;
	        case 'Enter':
	            e.preventDefault();
	            this.startEditing();
	            break;
	        case "n":
	        	e.preventDefault();
	        	this.addNewRow();
	        	break;
	        case "Delete":
	        	e.preventDefault();
	        	this.removeCurrentRow();
	        	break;

	        default:
	        	e.preventDefault();
	        	const columnName = this.columns[this.currentCell.col];
	        	if (columnName === "Status") return;
	        	if (!isPrintableCharacter(e)) return;
	        	this.startEditing(e.key);
	        	break;
	    }
	}

	handleEditingKeyDown(e) {
		if (e.key == "Enter") {
			e.preventDefault();
			this.confirmEdit();
		} else if (e.key == "Escape") {
			e.preventDefault();
			this.cancelEdit();
		}
	}

	moveSelection(row, col) {
		row = Math.max(0, Math.min(row, this.rows - 1));
		col = Math.max(0, Math.min(col, this.columns.length - 1));
		this.selectCell(row, col);
	}

	selectCell(row, col) {
		const prevSelected = document.querySelector(".selected");
		if (prevSelected) {
			prevSelected.classList.remove("selected");
		}

		this.currentCell = {row, col};
        const newSelected = document.querySelector(`[data-row="${row}"][data-col="${col}"]`);
        if (newSelected) {
            newSelected.classList.add('selected');
            newSelected.scrollIntoView({block: "nearest"});
        }
	}

	startEditing(initialKey=null) {
		this.editing = true;
		const cell = document.querySelector(`[data-row="${this.currentCell.row}"][data-col="${this.currentCell.col}"]`);
                
        const columnName = this.columns[this.currentCell.col];
        let currentValue = this.data[this.currentCell.row][columnName];        

        // Save the original text content
        this.originalValue = currentValue;
        this.originalDisplay = cell.textContent;


        if (columnName == "Status") {
        	// Create select element
            const select = document.createElement('select');
            select.className = 'status-dropdown';
            
            // Add options
            statusOptions.forEach(option => {
                const optionEl = document.createElement('option');
                optionEl.value = option;
                optionEl.textContent = option;
                if (option === currentValue) {
                    optionEl.selected = true;
                }
                select.appendChild(optionEl);
            });
            
            // Clear cell and add dropdown
            cell.textContent = '';
            cell.appendChild(select);
            
            // Focus dropdown
            select.focus();
            
            // Add click event to prevent bubbling
            select.addEventListener('click', (e) => {
                e.stopPropagation();
            });

        }

        else {
	        // Create input element
	        const input = document.createElement('input');
	        input.className = 'cell-input';


	        if (initialKey) input.value = initialKey
	        else input.value = currentValue;
	        
	        // Clear and add input
	        cell.textContent = '';
	        cell.appendChild(input);
	        
	        // Focus and select all text
	        input.focus();
	        if (!initialKey) input.select(); 	
        }

       
	}

	confirmEdit() {
        const cell = document.querySelector(`[data-row="${this.currentCell.row}"][data-col="${this.currentCell.col}"]`);
        const input = cell.querySelector('input');
        const columnName = this.columns[this.currentCell.col];
        
        // Update data
        if (columnName === 'Date') {
            // Validate date format
            try {
                const date = input.value.split("/").length > 2 ? new Date(input.value) : new Date(input.value + "/2026");
                if (!isNaN(date.getTime())) {
                	const new_date = `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
                    this.data[this.currentCell.row][columnName] = new_date;
                    cell.textContent = formatDate(new_date);
                } else {
                    cell.textContent = this.originalDisplay;
                }
            } catch (e) {
                cell.textContent = this.originalDisplay;
            }
        } 
        else if (columnName == "Status") {
        	const select = cell.querySelector("select");
        	if (select) {
        		const newStatus = select.value;
        		const oldStatus = this.data[this.currentCell.row][columnName];

        		this.data[this.currentCell.row][columnName] = newStatus;
        		cell.textContent = newStatus;

        		cell.className = `status cell ${getStatusClass(newStatus)}`
        		
        		// Track completion timestamp
        		if (newStatus === "Done" && oldStatus !== "Done") {
        			this.data[this.currentCell.row].completedAt = new Date().toISOString();
        		} else if (newStatus !== "Done") {
        			this.data[this.currentCell.row].completedAt = null;
        		}
        	}
        }
        else {
            this.data[this.currentCell.row][columnName] = input.value;
            cell.textContent = input.value;
        }
        

        this.saveToStorage();
        // Exit edit mode
        this.editing = false;
        
        // Keep the cell selected
        this.moveSelection(this.currentCell.row, this.currentCell.col + 1);

        if (columnName == "Date") {
        	this.renderAssignments();
        	this.moveSelection(this.currentCell.row, this.currentCell.col);
        }
    }
    
    cancelEdit() {
        const cell = document.querySelector(`[data-row="${this.currentCell.row}"][data-col="${this.currentCell.col}"]`);
        
        // Restore original display value
        cell.textContent = this.originalDisplay;
        
        // Exit edit mode
        this.editing = false;
        
        // Keep the cell selected
        this.selectCell(this.currentCell.row, this.currentCell.col);
    }

    addNewRow() {
    	const formattedToday = `9999/01/01`

    	const newAssignment = {"Date": formattedToday, "Class": "N/A", "Assignment": "NAME", "Status": "Not Started"}
    	this.data.push(newAssignment)
    	this.rows = this.data.length 

    	this.renderAssignments()
    	this.selectCell(this.rows-1, 0)

    	this.saveToStorage();
    }

    removeCurrentRow() {
    	if (this.data.length <= 1) {
    		console.log("no rows to remove...")
    		return;
    	}

    	const curIdx = this.currentCell.row;
    	this.data.splice(curIdx, 1);
    	this.rows = this.data.length;

    	this.renderAssignments();

    	const newRowIndex = Math.min(curIdx, this.rows - 1);
    	this.selectCell(newRowIndex, this.currentCell.col);

    	this.saveToStorage();
    }


    saveToStorage() {
    	assignments = this.data; // Update shared data
    	if (typeof chrome !== "undefined" && chrome.storage) {
    		chrome.storage.local.set({
    			"assignments": this.data,
    			"completed": this.completed_data,
    			"classOrder": classOrder
    		}, () => {
    			console.log("Assignments saved to storage.")
    		})
    	}
    	else console.log("Chrome storage not available. could not save.")
    }

}