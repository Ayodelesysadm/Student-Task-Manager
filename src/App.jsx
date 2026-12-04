import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./App.css";

/* ============================================================
   CONSTANTS
============================================================ */

const EMPTY_FORM = { title: "", description: "", dueDate: "", priority: "medium" };
const EMPTY_AUTH = { fullName: "", email: "", password: "" };
const DEFAULT_FILTERS = { search: "", status: "all", priority: "all", sort: "earliest" };

// Used when sorting by priority (lower number = higher priority)
const PRIORITY_RANK = { high: 1, medium: 2, low: 3 };

// Dropdown options as [value, label]
const PRIORITY_OPTIONS = [
  ["low", "Low"],
  ["medium", "Medium"],
  ["high", "High"],
];

const STATUS_FILTER_OPTIONS = [
  ["all", "All Statuses"],
  ["pending", "Pending"],
  ["completed", "Completed"],
];

const PRIORITY_FILTER_OPTIONS = [
  ["all", "All Priorities"],
  ["high", "High Priority"],
  ["medium", "Medium Priority"],
  ["low", "Low Priority"],
];

const SORT_OPTIONS = [
  ["earliest", "Earliest Due Date"],
  ["latest", "Latest Due Date"],
  ["newest", "Recently Added"],
  ["priority", "Highest Priority"],
];

/* ============================================================
   HELPER FUNCTIONS
============================================================ */

// Today's date as YYYY-MM-DD in local time
function today() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

// Turns "2026-12-04" into "4 Dec 2026"
function formatDate(date) {
  if (!date) return "No due date";

  return new Date(date + "T00:00:00").toLocaleDateString("en-IE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// An assignment is overdue if it is not completed and its due date has passed
function isOverdue(assignment) {
  return (
    assignment.status !== "completed" &&
    assignment.due_date &&
    assignment.due_date < today()
  );
}

// Keeps assignments that match the search text, status and priority filters
function filterAssignments(assignments, filters) {
  const term = filters.search.toLowerCase().trim();

  return assignments.filter((a) => {
    const text = `${a.title || ""} ${a.description || ""}`.toLowerCase();

    return (
      text.includes(term) &&
      (filters.status === "all" || a.status === filters.status) &&
      (filters.priority === "all" || a.priority === filters.priority)
    );
  });
}

// Compares due dates (direction 1 = earliest first, -1 = latest first).
// Assignments without a due date always go to the bottom.
function compareDueDates(a, b, direction) {
  if (!a.due_date) return 1;
  if (!b.due_date) return -1;
  return direction * a.due_date.localeCompare(b.due_date);
}

// Returns a sorted copy of the list
function sortAssignments(assignments, order) {
  return [...assignments].sort((a, b) => {
    if (order === "earliest") return compareDueDates(a, b, 1);
    if (order === "latest") return compareDueDates(a, b, -1);

    if (order === "newest") {
      return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    }

    if (order === "priority") {
      return (PRIORITY_RANK[a.priority] || 4) - (PRIORITY_RANK[b.priority] || 4);
    }

    return 0;
  });
}

/* ============================================================
   SMALL COMPONENTS
============================================================ */

// Renders a list of [value, label] pairs as <option> tags
function Options({ options }) {
  return options.map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

// One number card on the dashboard
function StatCard({ label, value }) {
  return (
    <div className="stat-card">
      <p>{label}</p>
      <h2>{value}</h2>
    </div>
  );
}

// Login / registration page
function AuthPage({
  auth,
  isSigningUp,
  isSubmitting,
  status,
  onChange,
  onSubmit,
  onSwitchMode,
}) {
  return (
    <main className="auth-page">
      <h1>Student Task Manager</h1>
      <h2>{isSigningUp ? "Create an account" : "Log in"}</h2>

      <form onSubmit={onSubmit}>
        {isSigningUp && (
          <input
            name="fullName"
            placeholder="Full name"
            value={auth.fullName}
            onChange={onChange}
            required
          />
        )}

        <input
          name="email"
          type="email"
          placeholder="Email address"
          value={auth.email}
          onChange={onChange}
          required
        />

        <input
          name="password"
          type="password"
          placeholder="Password"
          value={auth.password}
          onChange={onChange}
          required
          minLength={6}
        />

        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Please wait..." : isSigningUp ? "Create account" : "Log in"}
        </button>
      </form>

      {status && <p className="status">{status}</p>}

      <p>
        {isSigningUp ? "Already have an account?" : "Don't have an account?"}
        <button type="button" onClick={onSwitchMode}>
          {isSigningUp ? "Log in" : "Sign up"}
        </button>
      </p>
    </main>
  );
}

// Add / edit assignment form
function AssignmentForm({ form, isEditing, isSubmitting, onChange, onSubmit, onCancel }) {
  return (
    <form className="assignment-form" onSubmit={onSubmit}>
      <h3>{isEditing ? "Edit Assignment" : "Add New Assignment"}</h3>

      <label htmlFor="title">Assignment Title</label>
      <input
        id="title"
        name="title"
        placeholder="Enter assignment title"
        value={form.title}
        onChange={onChange}
        required
      />

      <label htmlFor="description">Description</label>
      <textarea
        id="description"
        name="description"
        placeholder="Enter assignment description"
        rows="4"
        value={form.description}
        onChange={onChange}
      />

      <label htmlFor="dueDate">Due Date</label>
      <input
        id="dueDate"
        name="dueDate"
        type="date"
        value={form.dueDate}
        onChange={onChange}
      />

      <label htmlFor="priority">Priority</label>
      <select id="priority" name="priority" value={form.priority} onChange={onChange}>
        <Options options={PRIORITY_OPTIONS} />
      </select>

      <div className="assignment-actions">
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : isEditing ? "Update Assignment" : "Save Assignment"}
        </button>
        <button type="button" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// Search box, status / priority filters and sort dropdown
function AssignmentFilters({ filters, onChange }) {
  return (
    <div className="assignment-filters">
      <input
        name="search"
        type="search"
        placeholder="Search assignments..."
        value={filters.search}
        onChange={onChange}
      />

      <select name="status" value={filters.status} onChange={onChange}>
        <Options options={STATUS_FILTER_OPTIONS} />
      </select>

      <select name="priority" value={filters.priority} onChange={onChange}>
        <Options options={PRIORITY_FILTER_OPTIONS} />
      </select>

      <select name="sort" value={filters.sort} onChange={onChange}>
        <Options options={SORT_OPTIONS} />
      </select>
    </div>
  );
}

// One assignment in the list
function AssignmentCard({ assignment, busy, isSubmitting, onToggle, onEdit, onDelete }) {
  // True while this card is being updated or deleted
  const isBusy = busy?.id === assignment.id;

  return (
    <article className="assignment-card">
      <h3>{assignment.title}</h3>
      <p>{assignment.description || "No description provided."}</p>
      <p>Due: {formatDate(assignment.due_date)}</p>

      <div className="assignment-meta">
        <span>Priority: {assignment.priority}</span>
        <span>Status: {assignment.status}</span>
      </div>

      {isOverdue(assignment) && <p className="overdue">Overdue</p>}

      <div className="assignment-actions">
        <button onClick={() => onToggle(assignment)} disabled={isBusy}>
          {isBusy && busy.action === "update"
            ? "Updating..."
            : assignment.status === "completed"
              ? "Mark as Pending"
              : "Mark as Completed"}
        </button>

        <button
          className="edit-button"
          onClick={() => onEdit(assignment)}
          disabled={isBusy || isSubmitting}
        >
          Edit
        </button>

        <button
          className="delete-button"
          onClick={() => onDelete(assignment)}
          disabled={isBusy}
        >
          {isBusy && busy.action === "delete" ? "Deleting..." : "Delete"}
        </button>
      </div>
    </article>
  );
}

/* ============================================================
   MAIN APP
============================================================ */

function App() {
  /* ---------- State ---------- */

  const [session, setSession] = useState(null);
  const [status, setStatus] = useState(""); // message shown to the user

  // Login / registration
  const [auth, setAuth] = useState(EMPTY_AUTH);
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false); // shared by auth and save

  // Assignments
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(null); // { id, action } while updating or deleting
  const [form, setForm] = useState(EMPTY_FORM);

  // Search, filters and sorting
  const [filters, setFilters] = useState(DEFAULT_FILTERS);

  /* ---------- Session ---------- */

  // Load the current session and listen for login / logout
  useEffect(() => {
    supabase.auth.getSession().then(({ data, error }) => {
      if (error) setStatus(error.message);
      else setSession(data.session);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  // Load assignments when the user logs in, clear them when they log out
  useEffect(() => {
    if (!session) {
      setAssignments([]);
      return;
    }

    async function loadAssignments() {
      setLoading(true);

      const { data, error } = await supabase
        .from("Assignments")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) setStatus(error.message);
      else setAssignments(data || []);

      setLoading(false);
    }

    loadAssignments();
  }, [session]);

  /* ---------- Auth actions ---------- */

  function updateAuthField(event) {
    setAuth({ ...auth, [event.target.name]: event.target.value });
  }

  function switchAuthMode() {
    setIsSigningUp(!isSigningUp);
    setStatus("");
  }

  // Log in or sign up, depending on the current mode
  async function handleAuth(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setStatus("");

    const credentials = { email: auth.email.trim(), password: auth.password };

    const { data, error } = isSigningUp
      ? await supabase.auth.signUp({
          ...credentials,
          options: { data: { full_name: auth.fullName.trim() } },
        })
      : await supabase.auth.signInWithPassword(credentials);

    if (error) {
      setStatus(error.message);
    } else if (isSigningUp && !data.session) {
      setStatus("Account created. Please check your email to confirm your account.");
    } else {
      setStatus(isSigningUp ? "Account created successfully." : "Logged in successfully.");
    }

    setIsSubmitting(false);
  }

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();
    setStatus(error ? error.message : "You have been logged out.");
  }

  /* ---------- Form actions ---------- */

  function updateFormField(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  // Clear and hide the form
  function closeForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(false);
  }

  function openForm() {
    setStatus("");
    setShowForm(true);
  }

  // Fill the form with an existing assignment
  function startEditing(assignment) {
    setForm({
      title: assignment.title || "",
      description: assignment.description || "",
      dueDate: assignment.due_date || "",
      priority: assignment.priority || "medium",
    });
    setEditingId(assignment.id);
    setShowForm(true);
    setStatus("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /* ---------- Assignment actions ---------- */

  // Add a new assignment or update the one being edited
  async function handleSave(event) {
    event.preventDefault();
    if (!session) return;

    setIsSubmitting(true);
    setStatus("");

    const values = {
      title: form.title.trim(),
      description: form.description.trim(),
      due_date: form.dueDate || null,
      priority: form.priority,
    };

    const query = editingId
      ? supabase.from("Assignments").update(values).eq("id", editingId)
      : supabase.from("Assignments").insert([{ ...values, status: "pending" }]);

    const { data, error } = await query.select().single();

    if (error) {
      setStatus(error.message);
    } else {
      setAssignments((prev) =>
        editingId ? prev.map((a) => (a.id === editingId ? data : a)) : [data, ...prev]
      );
      setStatus(editingId ? "Assignment updated." : "Assignment added.");
      closeForm();
    }

    setIsSubmitting(false);
  }

  async function handleDelete(assignment) {
    if (!window.confirm(`Delete "${assignment.title}"?`)) return;

    setBusy({ id: assignment.id, action: "delete" });
    setStatus("");

    const { error } = await supabase.from("Assignments").delete().eq("id", assignment.id);

    if (error) {
      setStatus(error.message);
    } else {
      setAssignments((prev) => prev.filter((a) => a.id !== assignment.id));
      if (editingId === assignment.id) closeForm();
      setStatus("Assignment deleted.");
    }

    setBusy(null);
  }

  // Switch an assignment between pending and completed
  async function handleToggle(assignment) {
    const newStatus = assignment.status === "completed" ? "pending" : "completed";

    setBusy({ id: assignment.id, action: "update" });
    setStatus("");

    const { data, error } = await supabase
      .from("Assignments")
      .update({ status: newStatus })
      .eq("id", assignment.id)
      .select()
      .single();

    if (error) {
      setStatus(error.message);
    } else {
      setAssignments((prev) => prev.map((a) => (a.id === assignment.id ? data : a)));
      setStatus(
        newStatus === "completed"
          ? "Assignment marked as completed."
          : "Assignment moved back to pending."
      );
    }

    setBusy(null);
  }

  /* ---------- Filters ---------- */

  function updateFilter(event) {
    setFilters({ ...filters, [event.target.name]: event.target.value });
  }

  /* ---------- Derived data ---------- */

  const total = assignments.length;
  const completed = assignments.filter((a) => a.status === "completed").length;
  const pending = total - completed;

  const visibleAssignments = sortAssignments(
    filterAssignments(assignments, filters),
    filters.sort
  );

  /* ---------- Logged-out view ---------- */

  if (!session) {
    return (
      <AuthPage
        auth={auth}
        isSigningUp={isSigningUp}
        isSubmitting={isSubmitting}
        status={status}
        onChange={updateAuthField}
        onSubmit={handleAuth}
        onSwitchMode={switchAuthMode}
      />
    );
  }

  /* ---------- Dashboard view ---------- */

  const displayName = session.user.user_metadata?.full_name?.trim() || session.user.email;

  return (
    <main className="dashboard">
      {/* Header */}
      <header className="dashboard-header">
        <div>
          <h1>Student Task Manager</h1>
          <p>Welcome back, {displayName}!</p>
        </div>
        <button onClick={handleLogout}>Log out</button>
      </header>

      {/* Statistics */}
      <section className="stats-grid">
        <StatCard label="Total Assignments" value={total} />
        <StatCard label="Pending" value={pending} />
        <StatCard label="Completed" value={completed} />
      </section>

      {/* Assignments */}
      <section className="assignments-panel">
        <div className="assignments-header">
          <h2>My Assignments</h2>
          {!showForm && <button onClick={openForm}>+ Add Assignment</button>}
        </div>

        {showForm && (
          <AssignmentForm
            form={form}
            isEditing={Boolean(editingId)}
            isSubmitting={isSubmitting}
            onChange={updateFormField}
            onSubmit={handleSave}
            onCancel={closeForm}
          />
        )}

        {status && <p className="status">{status}</p>}

        <AssignmentFilters filters={filters} onChange={updateFilter} />

        {loading ? (
          <p>Loading assignments...</p>
        ) : total === 0 ? (
          <p>You haven't added any assignments yet.</p>
        ) : visibleAssignments.length === 0 ? (
          <p>No assignments match your search or filters.</p>
        ) : (
          <div className="assignment-list">
            {visibleAssignments.map((assignment) => (
              <AssignmentCard
                key={assignment.id}
                assignment={assignment}
                busy={busy}
                isSubmitting={isSubmitting}
                onToggle={handleToggle}
                onEdit={startEditing}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}

export default App;