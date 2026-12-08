import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";

import {
  getFirestore,
  collection,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

// FIREBASE CONFIG
const firebaseConfig = {
  apiKey: "AIzaSyCFE18WVHNwsG530dlLUa1mBIm82KWCh9Q",
  authDomain: "job-alert-india-47e81.firebaseapp.com",
  databaseURL: "https://job-alert-india-47e81-default-rtdb.firebaseio.com",
  projectId: "job-alert-india-47e81",
  storageBucket: "job-alert-india-47e81.firebasestorage.app",
  messagingSenderId: "512892227647",
  appId: "1:512892227647:web:4c0bb6efe99388b29ee88a",
  measurementId: "G-7GBYRNP5KN"
};

const ADMIN_UID = "mEwDqjNFYPXVmzGQNsyJvF0s9tD3";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let allJobs = [];
let editingJobId = null;

const $ = id => document.getElementById(id);

function getValue(id) {
  return $(id)?.value?.trim() || "";
}

function setMessage(id, message) {
  if ($(id)) $(id).textContent = message;
}

// LOAD JOBS
async function loadJobs() {
  const container = $("jobsContainer") || $("jobList") || $("jobsGrid");

  if (container) {
    container.innerHTML = "<p>Loading jobs...</p>";
  }

  try {
    const snapshot = await getDocs(collection(db, "jobs"));

    allJobs = snapshot.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    allJobs.sort((a, b) => {
      const da = a.createdAt?.seconds || 0;
      const dbb = b.createdAt?.seconds || 0;
      return dbb - da;
    });

    displayJobs(allJobs);
    displayManageJobs();

    if ($("totalJobs")) $("totalJobs").textContent = allJobs.length;
    if ($("jobCount")) $("jobCount").textContent = allJobs.length;

  } catch (error) {
    console.error(error);
    if (container) {
      container.innerHTML = "<p>Jobs load nahi ho paayi. Firebase settings check karein.</p>";
    }
  }
}

// DISPLAY JOBS
function displayJobs(jobs) {
  const container = $("jobsContainer") || $("jobList") || $("jobsGrid");

  if (!container) {
    console.error("Jobs container HTML mein nahi mila.");
    return;
  }

  if (jobs.length === 0) {
    container.innerHTML = '<div class="empty">No jobs available right now.</div>';
    return;
  }

  container.innerHTML = jobs.map(job => `
    <div class="job">
      <span class="tag">${escapeHTML(job.category || "Job")}</span>
      <h3>${escapeHTML(job.jobTitle || "Job Opening")}</h3>
      <p><strong>Company:</strong> ${escapeHTML(job.company || "Not mentioned")}</p>
      <p><strong>Location:</strong> ${escapeHTML(job.location || "India")}</p>
      <p><strong>Salary:</strong> ${escapeHTML(job.salary || "As per company")}</p>
      <p><strong>Employment:</strong> ${escapeHTML(job.employmentType || "Not mentioned")}</p>
      <p>${escapeHTML(job.description || "")}</p>
      <p><strong>Last Date:</strong> ${escapeHTML(job.validThrough || "Check notification")}</p>
      ${job.applyLink ? `<a class="apply" href="${safeURL(job.applyLink)}" target="_blank" rel="noopener">Apply Now</a>` : ""}
      ${job.id ? `<button class="details-link" onclick="viewJob('${job.id}')">View Details</button>` : ""}
    </div>
  `).join("");
}

// SEARCH AND FILTER
function showFilteredJobs() {
  const search = (getValue("searchInput") || getValue("jobSearch")).toLowerCase();
  const category = getValue("categoryFilter") || getValue("categorySelect");

  const filtered = allJobs.filter(job => {
    const text = [
      job.jobTitle,
      job.company,
      job.location,
      job.category,
      job.description
    ].join(" ").toLowerCase();

    const matchesSearch = !search || text.includes(search);
    const matchesCategory = !category || category === "All" || job.category === category;

    return matchesSearch && matchesCategory;
  });

  displayJobs(filtered);
}

// ADMIN LOGIN
const loginForm = $("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = getValue("adminEmail") || getValue("email") || getValue("loginEmail");
    const password = $("adminPassword")?.value || $("password")?.value || $("loginPassword")?.value;

    if (!email || !password) {
      alert("Please enter email and password.");
      return;
    }

    try {
      await signInWithEmailAndPassword(auth, email, password);
      alert("Login successful!");
    } catch (error) {
      alert("Login failed: " + error.message);
    }
  });
}

// AUTH CHECK
onAuthStateChanged(auth, user => {
  const loginSection = $("loginSection");
  const adminPanel = $("adminPanel");
  const adminArea = $("adminArea");

  const isAdmin = user && user.uid === ADMIN_UID;

  if (loginSection) loginSection.classList.toggle("hidden", !!isAdmin);
  if (adminPanel) adminPanel.classList.toggle("hidden", !isAdmin);
  if (adminArea) adminArea.classList.toggle("hidden", !isAdmin);

  if (isAdmin) {
    displayManageJobs();
  } else if (user) {
    signOut(auth);
  }
});

// SAVE OR UPDATE JOB
const jobForm = $("jobForm");

if (jobForm) {
  jobForm.addEventListener("submit", async event => {
    event.preventDefault();

    const user = auth.currentUser;

    if (!user || user.uid !== ADMIN_UID) {
      alert("Only admin can add jobs.");
      return;
    }

    const jobData = {
      jobTitle: getValue("jobTitle"),
      company: getValue("company"),
      location: getValue("location"),
      category: getValue("category"),
      salary: getValue("salary"),
      description: getValue("description"),
      datePosted: getValue("datePosted"),
      employmentType: getValue("employmentType"),
      jobCity: getValue("jobCity"),
      jobState: getValue("jobState"),
      jobCountry: getValue("jobCountry"),
      validThrough: getValue("validThrough"),
      applyLink: getValue("applyLink"),
      updatedAt: serverTimestamp()
    };

    if (!jobData.jobTitle || !jobData.company) {
      alert("Job Title aur Company Name bharna zaroori hai.");
      return;
    }

    try {
      if (editingJobId) {
        await updateDoc(doc(db, "jobs", editingJobId), jobData);
        alert("Job updated successfully!");
      } else {
        jobData.createdAt = serverTimestamp();
        await addDoc(collection(db, "jobs"), jobData);
        alert("Job added successfully!");
      }

      resetJobForm();
      await loadJobs();

    } catch (error) {
      alert("Error: " + error.message);
    }
  });
}

// ADMIN JOB LIST
function displayManageJobs() {
  const container = $("manageJobs") || $("manageJobsList");

  if (!container) return;

  container.innerHTML = allJobs.map(job => `
    <div class="manage-card">
      <strong>${escapeHTML(job.jobTitle || "")}</strong>
      <p>${escapeHTML(job.company || "")} - ${escapeHTML(job.location || "")}</p>
      <button onclick="editJob('${job.id}')">Edit</button>
      <button class="danger" onclick="deleteJob('${job.id}')">Delete</button>
    </div>
  `).join("") || "<p>No jobs added yet.</p>";
}

// EDIT JOB
function editJob(id) {
  const job = allJobs.find(item => item.id === id);
  if (!job) return;

  editingJobId = id;

  const fields = [
    "jobTitle", "company", "location", "category",
    "salary", "description", "datePosted", "employmentType",
    "jobCity", "jobState", "jobCountry", "validThrough", "applyLink"
  ];

  fields.forEach(field => {
    if ($(field)) $(field).value = job[field] || "";
  });

  window.scrollTo({ top: 0, behavior: "smooth" });
}

// DELETE JOB
async function deleteJob(id) {
  const user = auth.currentUser;

  if (!user || user.uid !== ADMIN_UID) {
    alert("Admin access required.");
    return;
  }

  if (!confirm("Are you sure you want to delete this job?")) return;

  try {
    await deleteDoc(doc(db, "jobs", id));
    alert("Job deleted.");
    await loadJobs();
  } catch (error) {
    alert("Delete failed: " + error.message);
  }
}

// RESET FORM
function resetJobForm() {
  if (jobForm) jobForm.reset();
  editingJobId = null;
}

// LOGOUT
async function logout() {
  try {
    await signOut(auth);
    alert("Logged out successfully.");
  } catch (error) {
    alert(error.message);
  }
}

// VIEW JOB
function viewJob(id) {
  const job = allJobs.find(item => item.id === id);
  if (!job) return;

  alert(
    "Job: " + (job.jobTitle || "") +
    "\nCompany: " + (job.company || "") +
    "\nLocation: " + (job.location || "") +
    "\nSalary: " + (job.salary || "") +
    "\nDescription: " + (job.description || "")
  );
}

// SAFE TEXT
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function safeURL(value) {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "#";
  } catch {
    return "#";
  }
}

// MAKE FUNCTIONS AVAILABLE TO HTML BUTTONS
window.showFilteredJobs = showFilteredJobs;
window.editJob = editJob;
window.deleteJob = deleteJob;
window.resetJobForm = resetJobForm;
window.logout = logout;
window.viewJob = viewJob;

// START WEBSITE
loadJobs();

if ($("searchInput")) $("searchInput").addEventListener("input", showFilteredJobs);
if ($("jobSearch")) $("jobSearch").addEventListener("input", showFilteredJobs);
if ($("categoryFilter")) $("categoryFilter").addEventListener("change", showFilteredJobs);
if ($("categorySelect")) $("categorySelect").addEventListener("change", showFilteredJobs);
