
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js";

import {
  getFirestore, collection, getDocs, addDoc,
  updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js";

import {
  getAuth, signInWithEmailAndPassword,
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js";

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
const HOME_URL = location.origin + location.pathname;

function getValue(id) {
  return $(id)?.value?.trim() || "";
}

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
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

// LOAD JOBS
async function loadJobs() {
  const container = $("jobsContainer");

  if (container) container.innerHTML = "<p>Loading jobs...</p>";

  try {
    const snapshot = await getDocs(collection(db, "jobs"));

    allJobs = snapshot.docs.map(item => ({
      id: item.id,
      ...item.data()
    }));

    allJobs.sort((a, b) =>
      (b.createdAt?.seconds || 0) -
      (a.createdAt?.seconds || 0)
    );

    displayJobs(allJobs);
    displayManageJobs();

    if ($("totalJobs")) {
      $("totalJobs").textContent = allJobs.length;
    }

    if ($("jobCount")) {
      $("jobCount").textContent = allJobs.length;
    }

    handleCurrentPage();

  } catch (error) {
    console.error("Firebase error:", error);

    if (container) {
      container.innerHTML =
        "<p>Jobs load nahi ho paayi. Firebase settings check karein.</p>";
    }
  }
}

// DISPLAY JOB CARDS
function displayJobs(jobs) {
  const container = $("jobsContainer");
  if (!container) return;

  if (!jobs.length) {
    container.innerHTML =
      '<div class="empty">No jobs available right now.</div>';
    return;
  }

  container.innerHTML = jobs.map(job => {
    const applyURL = safeURL(job.applyLink);

    return `
      <div class="job">
        <span class="tag">${escapeHTML(job.category || "Job")}</span>
        <h3>${escapeHTML(job.jobTitle || "Job Opening")}</h3>

        <p><strong>Company:</strong>
        ${escapeHTML(job.company || "Not mentioned")}</p>

        <p><strong>Location:</strong>
        ${escapeHTML(job.location || "India")}</p>

        <p><strong>Salary:</strong>
        ${escapeHTML(job.salary || "As per company")}</p>

        <p><strong>Employment:</strong>
        ${escapeHTML(job.employmentType || "Not mentioned")}</p>

        <p>${escapeHTML(job.description || "")}</p>

        <p><strong>Last Date:</strong>
        ${escapeHTML(job.validThrough || "Check notification")}</p>

        ${applyURL ? `
          <a class="apply" href="${escapeHTML(applyURL)}"
             target="_blank" rel="noopener noreferrer">
             Apply Now
          </a>
        ` : ""}

        <button class="details-link"
          onclick="viewJob('${escapeHTML(job.id)}')">
          View Details
        </button>
      </div>
    `;
  }).join("");
}

// SEARCH AND FILTER
function showFilteredJobs() {
  const search = (
    getValue("searchInput") || getValue("jobSearch")
  ).toLowerCase();

  const category =
    getValue("categoryFilter") || getValue("categorySelect");

  const filtered = allJobs.filter(job => {
    const text = [
      job.jobTitle,
      job.company,
      job.location,
      job.category,
      job.description
    ].join(" ").toLowerCase();

    return (
      (!search || text.includes(search)) &&
      (!category || category === "All" || job.category === category)
    );
  });

  displayJobs(filtered);
}

// CREATE DETAILS PAGE
function createDetailsPage() {
  let page = $("jobDetailPage");

  if (!page) {
    page = document.createElement("main");
    page.id = "jobDetailPage";
    page.className = "container";
    page.style.cssText =
      "max-width:1000px;margin:25px auto;padding:15px;";

    document.body.insertBefore(
      page,
      document.querySelector("footer")
    );
  }

  return page;
}

// SALARY STRUCTURED DATA
function getBaseSalary(salaryText) {
  const salary = String(salaryText || "").trim();

  if (!salary) return undefined;

  if (/as per company|competitive|not disclosed|negotiable|not mentioned/i.test(salary)) {
    return undefined;
  }

  // Avoid interpreting shorthand such as 15k-20k incorrectly
  if (/\d\s*k\b/i.test(salary)) {
    return undefined;
  }

  const matches = [
    ...salary.matchAll(/(?:₹|Rs\.?|INR)?\s*([\d,]+(?:\.\d+)?)/gi)
  ];

  const amounts = matches
    .map(match => Number(match[1].replace(/,/g, "")))
    .filter(value => Number.isFinite(value) && value > 0);

  if (amounts.length === 0 || amounts.length > 2) {
    return undefined;
  }

  const value = {
    "@type": "QuantitativeValue"
  };

  if (amounts.length === 2) {
    value.minValue = Math.min(...amounts);
    value.maxValue = Math.max(...amounts);
  } else {
    value.value = amounts[0];
  }

  if (/per\s*month|monthly|\bpm\b|\/month/i.test(salary)) {
    value.unitText = "MONTH";
  } else if (/per\s*year|annual|annually|yearly|\/year/i.test(salary)) {
    value.unitText = "YEAR";
  } else if (/per\s*week|weekly|\/week/i.test(salary)) {
    value.unitText = "WEEK";
  } else if (/per\s*day|daily|\/day/i.test(salary)) {
    value.unitText = "DAY";
  } else if (/per\s*hour|hourly|\/hour/i.test(salary)) {
    value.unitText = "HOUR";
  }

  return {
    "@type": "MonetaryAmount",
    currency: "INR",
    value
  };
}

// JOB POSTING SCHEMA
function createJobSchema(job, url) {
  const schema = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.jobTitle || "Job Opening",
    description: job.description || job.jobTitle || "",
    datePosted: job.datePosted || undefined,

    validThrough: job.validThrough
      ? job.validThrough + "T23:59:00+05:30"
      : undefined,

    employmentType: ({
      "Full Time": "FULL_TIME",
      "Part Time": "PART_TIME",
      "Contract": "CONTRACTOR",
      "Work From Home": "TELECOMMUTE"
    })[job.employmentType] || undefined,

    hiringOrganization: {
      "@type": "Organization",
      name: job.company || "Company"
    },

    url
  };

  const baseSalary = getBaseSalary(job.salary);

  if (baseSalary) {
    schema.baseSalary = baseSalary;
  }

  const parts = String(job.location || "")
    .split(",")
    .map(x => x.trim())
    .filter(Boolean);

  const city = job.jobCity || parts[0] || "";
  const state = job.jobState || parts[1] || "";
  const country = job.jobCountry || parts[2] || "";

  if (city || state || country || job.streetAddress || job.postalCode) {
    schema.jobLocation = {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",

        ...(job.streetAddress
          ? { streetAddress: job.streetAddress }
          : {}),

        ...(city
          ? { addressLocality: city }
          : {}),

        ...(state
          ? { addressRegion: state }
          : {}),

        ...(job.postalCode
          ? { postalCode: job.postalCode }
          : {}),

        ...(country
          ? { addressCountry: country }
          : {})
      }
    };
  }

  Object.keys(schema).forEach(key => {
    if (schema[key] === undefined) {
      delete schema[key];
    }
  });

  return schema;
}

// SHOW JOB DETAILS
function renderJobDetails(job) {
  const page = createDetailsPage();

  const jobURL =
    HOME_URL + "?job=" + encodeURIComponent(job.id);

  const applyURL = safeURL(job.applyLink);
  const schema = createJobSchema(job, jobURL);

  let schemaTag = $("jobPostingSchema");

  if (!schemaTag) {
    schemaTag = document.createElement("script");
    schemaTag.id = "jobPostingSchema";
    schemaTag.type = "application/ld+json";
    document.head.appendChild(schemaTag);
  }

  schemaTag.textContent = JSON.stringify(schema);

  document.title =
    (job.jobTitle || "Job Opening") +
    " at " + (job.company || "Company") +
    " | Job Alert India";

  const descriptionTag =
    document.querySelector('meta[name="description"]');

  if (descriptionTag) {
    descriptionTag.content = (
      `${job.jobTitle || "Job"} at ${job.company || ""}. ` +
      `${job.location || "India"}. ${job.description || ""}`
    ).slice(0, 300);
  }

  const canonical =
    document.querySelector('link[rel="canonical"]');

  if (canonical) canonical.href = jobURL;

  const details = [
    ["Job Title", job.jobTitle],
    ["Company", job.company],
    ["Category", job.category],
    ["Location", job.location],
    ["Salary", job.salary],
    ["Employment Type", job.employmentType],
    ["City", job.jobCity],
    ["State", job.jobState],
    ["Country", job.jobCountry],
    ["Street Address", job.streetAddress],
    ["PIN Code", job.postalCode],
    ["Date Posted", job.datePosted],
    ["Last Date", job.validThrough]
  ];

  page.innerHTML = `
    <article class="info-section" style="
      background:white;padding:22px;border-radius:12px;
      box-shadow:0 2px 12px rgba(0,0,0,.08);
    ">

      <p>
        <a href="${escapeHTML(HOME_URL)}"
           onclick="showHome(event)">
           ← Back to All Jobs
        </a>
      </p>

      <span class="tag">
        ${escapeHTML(job.category || "Job")}
      </span>

      <h1 style="color:#173c68;margin-top:15px;">
        ${escapeHTML(job.jobTitle || "Job Opening")}
      </h1>

      <h3>${escapeHTML(job.company || "Company")}</h3>
      <hr>

      ${details.filter(item => item[1]).map(item => `
        <p>
          <strong>${escapeHTML(item[0])}:</strong>
          ${escapeHTML(item[1])}
        </p>
      `).join("")}

      <h2>Job Description</h2>

      <div style="line-height:1.8;white-space:pre-line;">
        ${escapeHTML(
          job.description ||
          "Please check the official notification."
        )}
      </div>

      <hr>

      ${applyURL ? `
        <a class="apply"
           href="${escapeHTML(applyURL)}"
           target="_blank" rel="noopener noreferrer">
           Apply Now
        </a>
      ` : `
        <p>Please check the official company notification for application details.</p>
      `}

      <p style="margin-top:25px;">
        <a href="${escapeHTML(HOME_URL)}"
           onclick="showHome(event)">
           Browse More Jobs
        </a>
      </p>

    </article>
  `;

  const main = document.querySelector("main.container");
  if (main) main.style.display = "none";

  page.style.display = "block";
  window.scrollTo(0, 0);
}

// OPEN JOB
function viewJob(id) {
  const job = allJobs.find(item => item.id === id);

  if (!job) {
    alert("Job not found.");
    return;
  }

  const url =
    HOME_URL + "?job=" + encodeURIComponent(id);

  history.pushState({ jobId: id }, "", url);
  renderJobDetails(job);
}

// RETURN HOME
function showHome(event, updateHistory = true) {
  if (event) event.preventDefault();

  if (updateHistory) {
    history.pushState({}, "", HOME_URL);
  }

  const page = $("jobDetailPage");
  const main = document.querySelector("main.container");

  if (page) page.style.display = "none";
  if (main) main.style.display = "";

  document.title =
    "Job Alert India - Latest Government & Private Jobs";

  const descriptionTag =
    document.querySelector('meta[name="description"]');

  if (descriptionTag) {
    descriptionTag.content =
      "Find latest Government and Private jobs in India. Search jobs by location, category and qualification.";
  }

  const canonical =
    document.querySelector('link[rel="canonical"]');

  if (canonical) canonical.href = HOME_URL;

  const schemaTag = $("jobPostingSchema");
  if (schemaTag) schemaTag.remove();

  window.scrollTo(0, 0);
}

// DIRECT JOB URL
function handleCurrentPage() {
  const jobId =
    new URLSearchParams(location.search).get("job");

  if (!jobId) return;

  const job = allJobs.find(item => item.id === jobId);

  if (job) {
    renderJobDetails(job);
  } else {
    const page = createDetailsPage();
    const main = document.querySelector("main.container");

    if (main) main.style.display = "none";

    page.innerHTML = `
      <div class="info-section">
        <h2>Job Not Found</h2>
        <p>This job may have been removed or is no longer available.</p>
        <a href="${escapeHTML(HOME_URL)}"
           onclick="showHome(event)">Back to Home</a>
      </div>
    `;
  }
}

// BROWSER BACK / FORWARD
window.addEventListener("popstate", () => {
  const jobId =
    new URLSearchParams(location.search).get("job");

  if (jobId) {
    const job = allJobs.find(item => item.id === jobId);
    if (job) renderJobDetails(job);
  } else {
    showHome(null, false);
  }
});

// ADMIN LOGIN
const loginForm = $("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const email = getValue("adminEmail");
    const password = $("adminPassword")?.value || "";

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

  if (loginSection) {
    loginSection.classList.toggle("hidden", !!isAdmin);
  }

  if (adminPanel) {
    adminPanel.classList.toggle("hidden", !isAdmin);
  }

  if (adminArea) {
    adminArea.classList.toggle("hidden", !isAdmin);
  }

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

      streetAddress: getValue("streetAddress"),
      postalCode: getValue("postalCode"),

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
        await updateDoc(
          doc(db, "jobs", editingJobId),
          jobData
        );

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

      <p>
        ${escapeHTML(job.company || "")}
        - ${escapeHTML(job.location || "")}
      </p>

      <button onclick="editJob('${escapeHTML(job.id)}')">
        Edit
      </button>

      <button class="danger"
        onclick="deleteJob('${escapeHTML(job.id)}')">
        Delete
      </button>
    </div>
  `).join("") || "<p>No jobs added yet.</p>";
}

// EDIT JOB
function editJob(id) {
  const job = allJobs.find(item => item.id === id);
  if (!job) return;

  editingJobId = id;

  const fields = [
    "jobTitle",
    "company",
    "location",
    "category",
    "salary",
    "description",
    "datePosted",
    "employmentType",
    "jobCity",
    "jobState",
    "jobCountry",
    "streetAddress",
    "postalCode",
    "validThrough",
    "applyLink"
  ];

  fields.forEach(field => {
    if ($(field)) {
      $(field).value = job[field] || "";
    }
  });

  const heading = $("jobFormHeading");
  if (heading) heading.textContent = "Edit Job";

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
}

// DELETE JOB
async function deleteJob(id) {
  const user = auth.currentUser;

  if (!user || user.uid !== ADMIN_UID) {
    alert("Admin access required.");
    return;
  }

  if (!confirm("Are you sure you want to delete this job?")) {
    return;
  }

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

  const heading = $("jobFormHeading");
  if (heading) heading.textContent = "Add New Job";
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

// GLOBAL FUNCTIONS
window.showFilteredJobs = showFilteredJobs;
window.editJob = editJob;
window.deleteJob = deleteJob;
window.resetJobForm = resetJobForm;
window.logout = logout;
window.viewJob = viewJob;
window.showHome = showHome;

// SEARCH EVENTS
if ($("searchInput")) {
  $("searchInput").addEventListener("input", showFilteredJobs);
}

if ($("jobSearch")) {
  $("jobSearch").addEventListener("input", showFilteredJobs);
}

if ($("categoryFilter")) {
  $("categoryFilter").addEventListener("change", showFilteredJobs);
}

if ($("categorySelect")) {
  $("categorySelect").addEventListener("change", showFilteredJobs);
}

// START WEBSITE
loadJobs();
