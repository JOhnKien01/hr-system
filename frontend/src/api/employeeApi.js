const API_URL = import.meta.env.VITE_API_URL?.trim(); // was REACT_APP_API_URL — wrong prefix for Vite

// --- DEBUG: confirms whether Vite is injecting env vars at build time ---
if (import.meta.env.DEV) {
  console.log('[env debug] All import.meta.env keys:', import.meta.env);
  console.log('[env debug] VITE_API_URL raw value:', import.meta.env.VITE_API_URL);
  console.log('[env debug] Resolved API_URL:', API_URL);
}
// --- end debug ---

if (!API_URL) {
  throw new Error('VITE_API_URL is not set. Check your .env file.');
}

async function extractError(response) {
  const errData = await response.json().catch(() => ({}));

  const message =
    errData.errors?.map((e) => e.msg).join(", ") ||
    errData.error ||
    errData.message ||
    `Server error: ${response.status}`;

  const err = new Error(message);
  err.fields = errData.fields || null;
  return err;
}

export async function getAllEmployees() {
  const response = await fetch(`${API_URL}/employees`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}

export async function getAllOfficialEmployees() {
  const response = await fetch(`${API_URL}//employees/official`);
  if (!response.ok) throw await extractError (response)
  return response.json();
}

export async function getEmployeeById(employeeId) {
  const response = await fetch(`${API_URL}/employees/${employeeId}`);
  if (!response.ok) throw await extractError(response);
  return response.json();
}


export async function createEmployee(employeeData) {
  const response = await fetch(`${API_URL}/employees`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(employeeData),
  });

  if (!response.ok) throw await extractError(response);
  return response.json();
}



