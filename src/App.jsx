import { useEffect, useState } from "react";
import { supabase } from "./lib/supabase";
import "./App.css";

const emptyForm = { title: "", description: "", dueDate: "", priority: "medium" };
const priorityRank = { high: 1, medium: 2, low: 3 };

function today() {
  const d = new Date();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${month}-${day}`;
}

function formatDate(date) {
  if (!date) return "No due date";
  return new Date(date + "T00:00:00").toLocaleDateString("en-IE", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function isOverdue(a) {
  return a.status !== "completed" && a.due_date && a.due_date < today();
}

// Assignments without a due date always go to the bottom
function compareDueDates(a, b, direction) {
  if (!a.due_date) return 1;
  if (!b.due_date) return -1;
  return direction * a.due_date.localeCompare(b.due_date);
}

function sortAssignments(list, order) {
  return [...list].sort((a, b) => {
    if (order === "earliest") return compareDueDates(a, b, 1);
    if (order === "latest") return compareDueDates(a, b, -1);
    if (order === "newest") return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    if (order === "priority") {
      return (priorityRank[a.priority] || 4) - (priorityRank[b.priority] || 4);
    }
    return 0;
  });
}

function App() {
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState("");

  // Auth form
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSigningUp, setIsSigningUp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Assignments
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [busy, setBusy] = useState(null); // { id, action }
  const [form, setForm] = useState(emptyForm);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState("earliest");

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

  async function handleAuth(event) {
    event.preventDefault();
    setIsSubmitting(true);
    setStatus("");

    const credentials = { email: email.trim(), password };

    const { data, error } = isSigningUp
      ? await supabase.auth.signUp({
          ...credentials,
          options: { data: { full_name: fullName.trim() } },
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

  function updateField(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  function closeForm() {
    setForm(emptyForm);
    setEditingId(null);
    setShowForm(false);
  }

  function openForm() {
    setStatus("");
    setShowForm(true);
  }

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

  const total = assignments.length;
  const completed = assignments.filter((a) => a.status === "completed").length;
  const pending = total - completed;

  const visibleAssignments = sortAssignments(
    assignments.filter((a) => {
      const term = search.toLowerCase().trim();
      const text = `${a.title || ""} ${a.description || ""}`.toLowerCase();

      return (
        text.includes(term) &&
        (statusFilter === "all" || a.status === statusFilter) &&
        (priorityFilter === "all" || a.priority === priorityFilter)
      );
    }),
    sortOrder
  );

  if (session) {
    const displayName = session.user.user_metadata?.full_name?.trim() || session.user.email;

    return (
      <main className="dashboard">
        <header className="dashboard-header">
          <div>
            <h1>Student Task Manager</h1>
            <p>Welcome back, {displayName}!</p>
          </div>
          <button onClick={handleLogout}>Log out</button>
        </header>

        <section className="stats-grid">
          <div className="stat-card">
            <p>Total Assignments</p>
            <h2>{total}</h2>
          </div>
          <div className="stat-card">
            <p>Pending</p>
            <h2>{pending}</h2>
          </div>
          <div className="stat-card">
            <p>Completed</p>
            <h2>{completed}</h2>
          </div>
        </section>

        <section className="assignments-panel">
          <div className="assignments-header">
            <h2>My Assignments</h2>
            {!showForm && <button onClick={openForm}>+ Add Assignment</button>}
          </div>

          {showForm && (
            <form className="assignment-form" onSubmit={handleSave}>
              <h3>{editingId ? "Edit Assignment" : "Add New Assignment"}</h3>

              <label htmlFor="title">Assignment Title</label>
              <input
                id="title"
                name="title"
                placeholder="Enter assignment title"
                value={form.title}
                onChange={updateField}
                required
              />

              <label htmlFor="description">Description</label>
              <textarea
                id="description"
                name="description"
                placeholder="Enter assignment description"
                rows="4"
                value={form.description}
                onChange={updateField}
              />

              <label htmlFor="dueDate">Due Date</label>
              <input
                id="dueDate"
                name="dueDate"
                type="date"
                value={form.dueDate}
                onChange={updateField}
              />

              <label htmlFor="priority">Priority</label>
              <select id="priority" name="priority" value={form.priority} onChange={updateField}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>

              <div className="assignment-actions">
                <button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : editingId ? "Update Assignment" : "Save Assignment"}
                </button>
                <button type="button" onClick={closeForm} disabled={isSubmitting}>
                  Cancel
                </button>
              </div>
            </form>
          )}

          {status && <p className="status">{status}</p>}

          <div className="assignment-filters">
            <input
              type="search"
              placeholder="Search assignments..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="completed">Completed</option>
            </select>

            <select value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
              <option value="all">All Priorities</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </select>

            <select value={sortOrder} onChange={(e) => setSortOrder(e.target.value)}>
              <option value="earliest">Earliest Due Date</option>
              <option value="latest">Latest Due Date</option>
              <option value="newest">Recently Added</option>
              <option value="priority">Highest Priority</option>
            </select>
          </div>

          {loading ? (
            <p>Loading assignments...</p>
          ) : total === 0 ? (
            <p>You haven't added any assignments yet.</p>
          ) : visibleAssignments.length === 0 ? (
            <p>No assignments match your search or filters.</p>
          ) : (
            <div className="assignment-list">
              {visibleAssignments.map((a) => {
                const isBusy = busy?.id === a.id;

                return (
                  <article className="assignment-card" key={a.id}>
                    <h3>{a.title}</h3>
                    <p>{a.description || "No description provided."}</p>
                    <p>Due: {formatDate(a.due_date)}</p>

                    <div className="assignment-meta">
                      <span>Priority: {a.priority}</span>
                      <span>Status: {a.status}</span>
                    </div>

                    {isOverdue(a) && <p className="overdue">Overdue</p>}

                    <div className="assignment-actions">
                      <button onClick={() => handleToggle(a)} disabled={isBusy}>
                        {isBusy && busy.action === "update"
                          ? "Updating..."
                          : a.status === "completed"
                            ? "Mark as Pending"
                            : "Mark as Completed"}
                      </button>

                      <button
                        className="edit-button"
                        onClick={() => startEditing(a)}
                        disabled={isBusy || isSubmitting}
                      >
                        Edit
                      </button>

                      <button
                        className="delete-button"
                        onClick={() => handleDelete(a)}
                        disabled={isBusy}
                      >
                        {isBusy && busy.action === "delete" ? "Deleting..." : "Delete"}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="auth-page">
      <h1>Student Task Manager</h1>
      <h2>{isSigningUp ? "Create an account" : "Log in"}</h2>

      <form onSubmit={handleAuth}>
        {isSigningUp && (
          <input
            placeholder="Full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
        )}

        <input
          type="email"
          placeholder="Email address"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />

        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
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
        <button
          type="button"
          onClick={() => {
            setIsSigningUp(!isSigningUp);
            setStatus("");
          }}
        >
          {isSigningUp ? "Log in" : "Sign up"}
        </button>
      </p>
    </main>
  );
}

export default App;