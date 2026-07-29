/**
 * CGPA Calculator Component — components/cgpa.js
 * 
 * Features:
 * - Dynamic semester/course management
 * - CGPA calculation using weighted GPA formula
 * - Future grade prediction (what GPA do I need to reach target CGPA?)
 * - Persistent storage via chrome.storage
 */

let ctx;

const $ = (sel) => document.querySelector(sel);

// Grade point mapping (US 4.0 scale)
const GRADE_POINTS = {
  'A+': 4.0, 'A': 4.0, 'A-': 3.7,
  'B+': 3.3, 'B': 3.0, 'B-': 2.7,
  'C+': 2.3, 'C': 2.0, 'C-': 1.7,
  'D+': 1.3, 'D': 1.0, 'D-': 0.7,
  'F': 0.0,
};

export function initCGPA(context) {
  ctx = context;

  const semestersContainer = $('#cgpaSemesters');
  const btnAddSemester = $('#btnAddSemester');
  const btnCalcCGPA = $('#btnCalcCGPA');
  const cgpaValue = $('#cgpaValue');
  const cgpaPrediction = $('#cgpaPrediction');
  const btnPredict = $('#btnPredict');
  const targetCGPA = $('#targetCGPA');
  const remainingSemesters = $('#remainingSemesters');
  const requiredGPA = $('#requiredGPA');

  let semesters = [];

  // Load saved data
  loadSavedData();

  // Add semester button
  btnAddSemester.addEventListener('click', () => {
    addSemester();
    saveSemesterData();
  });

  // Calculate button
  btnCalcCGPA.addEventListener('click', () => {
    calculateCGPA();
    cgpaPrediction.classList.remove('hidden');
    saveSemesterData();
  });

  // Predict button
  btnPredict.addEventListener('click', predictGrade);

  function addSemester(data = null) {
    const semIdx = semesters.length;
    const semester = data || {
      name: `Semester ${semIdx + 1}`,
      courses: [{ name: '', credits: 3, grade: 'A' }],
    };

    semesters.push(semester);
    renderSemesters();
  }

  function removeSemester(idx) {
    semesters.splice(idx, 1);
    renderSemesters();
    saveSemesterData();
  }

  function addCourse(semIdx) {
    semesters[semIdx].courses.push({ name: '', credits: 3, grade: 'A' });
    renderSemesters();
    saveSemesterData();
  }

  function removeCourse(semIdx, courseIdx) {
    semesters[semIdx].courses.splice(courseIdx, 1);
    renderSemesters();
    saveSemesterData();
  }

  function renderSemesters() {
    if (semesters.length === 0) {
      semestersContainer.innerHTML = `
        <div class="empty-state" style="padding: 24px;">
          <div class="empty-state-icon">📊</div>
          <h3>No Semesters</h3>
          <p>Click "+ Add Semester" to start calculating your CGPA.</p>
        </div>
      `;
      return;
    }

    const gradeOptions = Object.keys(GRADE_POINTS).map(g =>
      `<option value="${g}">${g}</option>`
    ).join('');

    semestersContainer.innerHTML = semesters.map((sem, semIdx) => `
      <div class="semester-card">
        <div class="semester-header">
          <span class="semester-title">${escapeHtml(sem.name)}</span>
          <button class="semester-remove" data-sem-idx="${semIdx}" title="Remove semester">×</button>
        </div>
        ${sem.courses.map((course, cIdx) => `
          <div class="semester-inputs" style="margin-bottom: 8px;">
            <div class="input-group">
              <label>Course Name</label>
              <input type="text" value="${escapeHtml(course.name)}" placeholder="e.g. Calculus I"
                data-sem="${semIdx}" data-course="${cIdx}" data-field="name">
            </div>
            <div class="input-group" style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
              <div>
                <label>Credits</label>
                <input type="number" value="${course.credits}" min="1" max="6"
                  data-sem="${semIdx}" data-course="${cIdx}" data-field="credits">
              </div>
              <div>
                <label>Grade</label>
                <select data-sem="${semIdx}" data-course="${cIdx}" data-field="grade">
                  ${Object.keys(GRADE_POINTS).map(g =>
                    `<option value="${g}" ${g === course.grade ? 'selected' : ''}>${g}</option>`
                  ).join('')}
                </select>
              </div>
            </div>
          </div>
        `).join('')}
        <div style="display: flex; gap: 8px; margin-top: 4px;">
          <button class="btn-secondary" style="font-size: 11px; padding: 4px 10px;" data-add-course="${semIdx}">+ Course</button>
          ${sem.courses.length > 1 ? `<button class="btn-secondary" style="font-size: 11px; padding: 4px 10px; color: var(--error);" data-remove-course="${semIdx}">- Course</button>` : ''}
        </div>
      </div>
    `).join('');

    // Bind events
    semestersContainer.querySelectorAll('.semester-remove').forEach(btn => {
      btn.addEventListener('click', () => removeSemester(parseInt(btn.dataset.semIdx)));
    });

    semestersContainer.querySelectorAll('[data-add-course]').forEach(btn => {
      btn.addEventListener('click', () => addCourse(parseInt(btn.dataset.addCourse)));
    });

    semestersContainer.querySelectorAll('[data-remove-course]').forEach(btn => {
      btn.addEventListener('click', () => {
        const semIdx = parseInt(btn.dataset.removeCourse);
        removeCourse(semIdx, semesters[semIdx].courses.length - 1);
      });
    });

    // Bind input changes
    semestersContainer.querySelectorAll('input, select').forEach(input => {
      input.addEventListener('change', () => {
        const semIdx = parseInt(input.dataset.sem);
        const courseIdx = parseInt(input.dataset.course);
        const field = input.dataset.field;

        if (semIdx !== undefined && courseIdx !== undefined && field) {
          const val = field === 'credits' ? parseInt(input.value) || 3 : input.value;
          semesters[semIdx].courses[courseIdx][field] = val;
          saveSemesterData();
        }
      });
    });
  }

  function calculateCGPA() {
    let totalQualityPoints = 0;
    let totalCredits = 0;

    for (const sem of semesters) {
      for (const course of sem.courses) {
        const gp = GRADE_POINTS[course.grade] ?? 0;
        const credits = course.credits || 3;
        totalQualityPoints += gp * credits;
        totalCredits += credits;
      }
    }

    const cgpa = totalCredits > 0 ? (totalQualityPoints / totalCredits) : 0;
    cgpaValue.textContent = cgpa.toFixed(2);

    // Color code
    if (cgpa >= 3.5) {
      cgpaValue.style.background = 'linear-gradient(135deg, #34d399, #6ee7b7)';
    } else if (cgpa >= 3.0) {
      cgpaValue.style.background = 'linear-gradient(135deg, #6366f1, #a78bfa)';
    } else if (cgpa >= 2.0) {
      cgpaValue.style.background = 'linear-gradient(135deg, #fbbf24, #f59e0b)';
    } else {
      cgpaValue.style.background = 'linear-gradient(135deg, #f87171, #ef4444)';
    }
    cgpaValue.style.webkitBackgroundClip = 'text';
    cgpaValue.style.webkitTextFillColor = 'transparent';
    cgpaValue.style.backgroundClip = 'text';

    return { cgpa, totalCredits };
  }

  function predictGrade() {
    const { cgpa, totalCredits } = calculateCGPA();
    const target = parseFloat(targetCGPA.value) || 3.5;
    const remaining = parseInt(remainingSemesters.value) || 2;

    // Assume average 15 credit hours per remaining semester
    const creditsPerSemester = 15;
    const futureCredits = remaining * creditsPerSemester;

    // target = (current_qp + future_qp) / (totalCredits + futureCredits)
    // future_qp = target * (totalCredits + futureCredits) - current_qp
    // required_gpa = future_qp / futureCredits

    const currentQP = cgpa * totalCredits;
    const futureQP = target * (totalCredits + futureCredits) - currentQP;
    const neededGPA = futureQP / futureCredits;

    if (neededGPA > 4.0) {
      requiredGPA.textContent = 'Not achievable (> 4.0)';
      requiredGPA.style.color = 'var(--error)';
    } else if (neededGPA < 0) {
      requiredGPA.textContent = `Already exceeded! (${neededGPA.toFixed(2)})`;
      requiredGPA.style.color = 'var(--success)';
    } else {
      requiredGPA.textContent = neededGPA.toFixed(2);
      requiredGPA.style.color = neededGPA > 3.5 ? 'var(--warning)' : 'var(--success)';
    }
  }

  // ─── Persistence ───

  async function saveSemesterData() {
    try {
      await chrome.storage.local.set({ cgpaSemesters: semesters });
    } catch {
      // Storage may not be available
    }
  }

  async function loadSavedData() {
    try {
      const stored = await chrome.storage.local.get('cgpaSemesters');
      if (stored.cgpaSemesters?.length) {
        semesters = stored.cgpaSemesters;
        renderSemesters();
        calculateCGPA();
        cgpaPrediction.classList.remove('hidden');
      } else {
        // Start with one empty semester
        addSemester();
      }
    } catch {
      addSemester();
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}
