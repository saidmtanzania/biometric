import { useState } from "react";
import { CheckCircle2, Info, Send, Terminal, Trash2, Upload, UserRound } from "lucide-react";
import { commandParameterDefinitions, commandPresets, enrollmentCredentialTypes, userCommandCatalog } from "../api/eventCatalog";

const userIdCommandIds = new Set(["1", "2", "3", "4", "6", "7", "8", "9"]);
const credentialTypeRequiredCommands = new Set(["2", "3", "4", "5", "6"]);

function validateEnrollmentForm(params) {
  const credentialType = String(params["cred-type"] || "");
  const selectedType = enrollmentCredentialTypes.find((type) => type.value === credentialType);

  if (!selectedType) {
    return "Select an enrollment type: Read Only Card, Smart Card, Finger, or Palm.";
  }

  if (!/^[A-Za-z0-9]{1,15}$/.test(String(params["user-id"] || ""))) {
    return "User ID is required and must be 1 to 15 letters or numbers.";
  }

  if (!/^(?:[1-9]|10)$/.test(String(params[selectedType.field] || ""))) {
    return `${selectedType.fieldLabel} must be between 1 and 10.`;
  }

  return "";
}

function validateCommandForm(commandId, params) {
  const commandKey = String(commandId);

  if (commandKey === "1") return validateEnrollmentForm(params);

  if (userIdCommandIds.has(commandKey) && !/^[A-Za-z0-9]{1,15}$/.test(String(params["user-id"] || ""))) {
    return "User ID is required and must be 1 to 15 letters or numbers.";
  }

  if (credentialTypeRequiredCommands.has(commandKey) && !/^[123]$/.test(String(params["cred-type"] || ""))) {
    return "Credential type must be 1 (Card), 2 (Finger), or 3 (Palm).";
  }

  if (commandKey === "3") {
    if (params["finger-no"] !== undefined && !/^(?:0|[1-9]|10)$/.test(String(params["finger-no"]))) return "Finger index must be between 0 and 10.";
    if (params["card-no"] !== undefined && !/^[012]$/.test(String(params["card-no"]))) return "Card index must be 0, 1, or 2.";
    if (params["palm-no"] !== undefined && !/^(?:0|[1-9]|10)$/.test(String(params["palm-no"]))) return "Palm index must be between 0 and 10.";
  }

  if (commandKey === "4") {
    if (params["finger-no"] !== undefined && !/^(?:[1-9]|10)$/.test(String(params["finger-no"]))) return "Finger index must be between 1 and 10.";
    if (params["palm-no"] !== undefined && !/^(?:[1-9]|10)$/.test(String(params["palm-no"]))) return "Palm index must be between 1 and 10.";
  }

  if (["8", "9"].includes(commandKey) && !/^[0123]$/.test(String(params["photo-format"] || ""))) return "Photo format must be 0 (JPEG), 1 (JPG), 2 (PNG), or 3 (BMP).";
  if (commandKey === "9" && !String(params.data || "").trim()) return "Photo data is required for set-user-photo.";

  return "";
}

function getCommandDefaults(commandId, params, mode) {
  const commandKey = String(commandId);
  const nextParams = {};

  if (mode === "users" && userIdCommandIds.has(commandKey) && params["user-id"]) {
    nextParams["user-id"] = params["user-id"];
  }

  if (commandKey === "1") {
    return { ...nextParams, "cred-type": "3", "finger-no": "1" };
  }

  Object.assign(nextParams, Object.fromEntries((commandParameterDefinitions[commandKey] || []).filter((field) => field.options).map((field) => [field.key, field.options[0][0]])));

  if (mode === "users" && commandKey === "6") nextParams["cred-type"] = "3";

  return nextParams;
}

function CommandParameterFields({ commandId, params, onChange, excludedKeys = [] }) {
  const fields = (commandParameterDefinitions[commandId] || []).filter((field) => !excludedKeys.includes(field.key));

  if (!fields.length) {
    return <div className="user-command-empty"><Info size={14} /><span>This command has no request fields. The device response will appear after acknowledgement.</span></div>;
  }

  return <div className="form-fields form-fields--two">{fields.map((field) => field.options ? <FormSelect key={field.key} label={field.label} value={params[field.key] ?? field.options[0][0]} options={field.options} onChange={(value) => onChange(field.key, value)} /> : field.multiline ? <label className="field-label" key={field.key}><span>{field.label}</span><textarea value={params[field.key] || ""} placeholder={field.placeholder} onChange={(event) => onChange(field.key, event.target.value)} /></label> : <FormField key={field.key} label={field.label} value={params[field.key] || ""} placeholder={field.placeholder} onChange={(value) => onChange(field.key, value)} />)}</div>;
}

export function FormField({ label, value, placeholder, onChange }) {
  return <label className="field-label">{label}<input value={value || ""} placeholder={placeholder} onChange={(event) => onChange(event.target.value)} /></label>;
}

export function FormSelect({ label, value, options, onChange }) {
  return <label className="field-label">{label}<select value={value ?? options[0]?.[0] ?? ""} onChange={(event) => onChange(event.target.value)}>{options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}</select></label>;
}

export function DeviceCommandForm({ mode = "operations", commandId, params, advancedParams, confirm, submitting, onCommandChange, onParamsChange, onAdvancedParamsChange, onConfirmChange, onSubmit, onMessage, onPhotoUpload, result, eyebrow, title, icon: Icon = Terminal, panelClassName = "", actionLabel, additionalPlaceholder }) {
  const [photoFile, setPhotoFile] = useState(null);
  const [photoUploadState, setPhotoUploadState] = useState("");
  const catalog = mode === "users" ? userCommandCatalog : commandPresets;
  const selectedCommand = catalog.find((command) => command.id === commandId);
  const commandKey = String(commandId);
  const requiresConfirmation = mode === "users" ? ["5", "7"].includes(commandKey) : Boolean(selectedCommand?.requiresConfirmation);
  const confirmationText = mode === "users"
    ? commandKey === "5" ? "I understand this removes every credential on the device." : "I understand this removes the selected user from the device."
    : "I understand this command may alter access, door, firmware, alarm, or device state.";

  function updateParam(key, value) {
    onParamsChange({ ...params, [key]: value });
  }

  function setCommandType(nextCommandId) {
    onCommandChange(nextCommandId, getCommandDefaults(nextCommandId, params, mode));
    onAdvancedParamsChange("");
    onConfirmChange(false);
    setPhotoFile(null);
    setPhotoUploadState("");
  }

  function setEnrollmentType(credentialType) {
    const selectedType = enrollmentCredentialTypes.find((type) => type.value === credentialType);
    const nextParams = { ...params, "cred-type": credentialType };

    for (const field of ["card", "finger-no", "palm-no"]) delete nextParams[field];
    if (selectedType) nextParams[selectedType.field] = "1";
    onParamsChange(nextParams);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    let extraParams = {};

    if (advancedParams.trim()) {
      try {
        extraParams = JSON.parse(advancedParams);
      } catch {
        onMessage({ tone: "error", text: "Additional command fields must be valid JSON." });
        return;
      }

      if (!extraParams || Array.isArray(extraParams) || typeof extraParams !== "object") {
        onMessage({ tone: "error", text: "Additional command fields must be a JSON object." });
        return;
      }
    }

    let submissionParams = Object.fromEntries(Object.entries({ ...params, ...extraParams }).filter(([, value]) => value !== "" && value !== undefined));

    if (commandKey === "9" && photoFile && onPhotoUpload) {
      setPhotoUploadState("uploading");

      try {
        const uploadedPhoto = await onPhotoUpload(photoFile);
        submissionParams = { ...submissionParams, data: uploadedPhoto.data, "photo-format": uploadedPhoto.photoFormat };
      } catch (error) {
        setPhotoUploadState("");
        onMessage({ tone: "error", text: error.message });
        return;
      }
    }

    setPhotoUploadState("");

    if (commandKey === "9" && !submissionParams.data) {
      onMessage({ tone: "error", text: "Select an image file before queueing set-user-photo." });
      return;
    }

    const validationMessage = validateCommandForm(commandKey, submissionParams);

    if (validationMessage) {
      onMessage({ tone: "error", text: validationMessage });
      return;
    }

    if (requiresConfirmation && !confirm) {
      onMessage({ tone: "error", text: "Confirm the destructive or disruptive device command before queueing it." });
      return;
    }

    await onSubmit(commandKey, submissionParams);
  }

  return (
    <section className={`panel form-panel ${panelClassName}`.trim()}>
      <div className="panel-heading"><div><span className="eyebrow">{eyebrow}</span><h3>{title}</h3></div><Icon size={17} className="panel-icon" /></div>
      <form onSubmit={handleSubmit}>
        <label className="field-label">{mode === "users" ? "Device action" : "Command"}<select value={commandId} onChange={(event) => setCommandType(event.target.value)}>{catalog.map((command) => <option key={command.id} value={command.id}>{command.id} · {command.label}</option>)}</select></label>
        <div className="user-command-meta"><span>{selectedCommand?.description}</span><span className={`risk-pill risk-pill--${selectedCommand?.risk}`}>{selectedCommand?.risk || "standard"}</span></div>
        {result}
        {commandKey === "1" ? <div className="form-fields form-fields--two"><FormSelect label="Enrollment type (cred-type)" value={params["cred-type"] || "3"} options={enrollmentCredentialTypes.map((type) => [type.value, `${type.value} · ${type.label}`])} onChange={setEnrollmentType} /><FormField label="User ID (user-id)" value={params["user-id"] || ""} placeholder="Up to 15 chars" onChange={(value) => updateParam("user-id", value)} />{(() => { const selectedType = enrollmentCredentialTypes.find((type) => type.value === (params["cred-type"] || "3")); return <FormField label={selectedType?.fieldLabel || "Enrollment count"} value={params[selectedType?.field] || "1"} placeholder="1 - 10" onChange={(value) => updateParam(selectedType?.field, value)} />; })()}</div> : <CommandParameterFields commandId={commandKey} params={params} onChange={updateParam} excludedKeys={commandKey === "9" && onPhotoUpload ? ["data"] : []} />}
        {commandKey === "9" && onPhotoUpload && <section className="photo-upload-panel"><div className="photo-upload-panel__heading"><div><span className="eyebrow">Photo payload</span><strong>Upload user image</strong></div><Upload size={17} className="panel-icon" /></div><label className="photo-upload-control"><input type="file" accept=".jpg,.jpeg,.png,.bmp,image/jpeg,image/png,image/bmp" onChange={(event) => { setPhotoFile(event.target.files?.[0] || null); setPhotoUploadState(""); }} /><span className="photo-upload-control__content"><Upload size={19} /><span><strong>{photoFile ? photoFile.name : "Choose an image"}</strong><small>{photoUploadState === "uploading" ? "Converting on the backend..." : photoFile ? "Ready to convert and queue" : "JPEG, PNG, or BMP · up to 50 KB"}</small></span></span></label>{photoFile && photoUploadState !== "uploading" && <div className="photo-upload-ready"><CheckCircle2 size={14} /><span>The backend will convert this image to base64 when queued.</span></div>}</section>}
        <label className="field-label"><span>Additional protocol fields (JSON)</span><textarea value={advancedParams} placeholder={additionalPlaceholder || '{"data-1":"template-or-vendor-field"}'} onChange={(event) => onAdvancedParamsChange(event.target.value)} /></label>
        {requiresConfirmation && <label className="confirm-check"><input type="checkbox" checked={confirm} onChange={(event) => onConfirmChange(event.target.checked)} /> <span>{confirmationText}</span></label>}
        <button className={`button ${requiresConfirmation ? "button--danger" : "button--primary"}`} type="submit" disabled={submitting || photoUploadState === "uploading"}><>{requiresConfirmation ? <Trash2 size={15} /> : <Send size={15} />}{photoUploadState === "uploading" ? "Converting..." : submitting ? "Queueing..." : actionLabel || "Queue command"}</></button>
      </form>
    </section>
  );
}

export function UserProfileForm({ params, onChange, onSubmit, submitting, eyebrow = "User profile", title = "Write config-id 10", icon: Icon = UserRound, className = "", description }) {
  function update(key, value) {
    onChange({ ...params, [key]: value });
  }

  return (
    <section className={`panel form-panel ${className}`.trim()}>
      <div className="panel-heading"><div><span className="eyebrow">{eyebrow}</span><h3>{title}</h3></div><Icon size={17} className="panel-icon" /></div>
      <form onSubmit={onSubmit}>
        <div className="form-fields form-fields--two"><FormField label="Reference user ID" value={params["ref-user-id"]} placeholder="8 digits" onChange={(value) => update("ref-user-id", value)} /><FormField label="User index" value={params["user-index"]} placeholder="Device index" onChange={(value) => update("user-index", value)} /><FormField label="User ID" value={params["user-id"]} placeholder="Up to 15 chars" onChange={(value) => update("user-id", value)} /><FormField label="Name" value={params.name} placeholder="Display name" onChange={(value) => update("name", value)} /><FormSelect label="User active" value={params["user-active"]} options={[["1", "Active"], ["0", "Inactive"]]} onChange={(value) => update("user-active", value)} /><FormSelect label="VIP" value={params.vip} options={[["0", "No"], ["1", "Yes"]]} onChange={(value) => update("vip", value)} /><FormSelect label="Validity enabled" value={params["validity-enable"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => update("validity-enable", value)} /><FormField label="End date DD" value={params["validity-date-dd"]} placeholder="DD" onChange={(value) => update("validity-date-dd", value)} /><FormField label="End date MM" value={params["validity-date-mm"]} placeholder="MM" onChange={(value) => update("validity-date-mm", value)} /><FormField label="End date YYYY" value={params["validity-date-yyyy"]} placeholder="YYYY" onChange={(value) => update("validity-date-yyyy", value)} /><FormField label="User PIN" value={params["user-pin"]} placeholder="1 - 6 digits" onChange={(value) => update("user-pin", value)} /><FormSelect label="Bypass finger" value={params["by-pass-finger"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => update("by-pass-finger", value)} /><FormSelect label="Bypass palm" value={params["by-pass-palm"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => update("by-pass-palm", value)} /><FormField label="Card 1" value={params.card1} placeholder="64-bit card value" onChange={(value) => update("card1", value)} /><FormField label="Card 2" value={params.card2} placeholder="64-bit card value" onChange={(value) => update("card2", value)} /><FormSelect label="Date of birth enabled" value={params["dob-enable"]} options={[["0", "Disabled"], ["1", "Enabled"]]} onChange={(value) => update("dob-enable", value)} /><FormField label="DOB DD" value={params["dob-dd"]} placeholder="DD" onChange={(value) => update("dob-dd", value)} /><FormField label="DOB MM" value={params["dob-mm"]} placeholder="MM" onChange={(value) => update("dob-mm", value)} /><FormField label="DOB YYYY" value={params["dob-yyyy"]} placeholder="YYYY" onChange={(value) => update("dob-yyyy", value)} /><FormField label="User group" value={params["user-group"]} placeholder="0 - 999" onChange={(value) => update("user-group", value)} /></div>
        {description && <p className="field-help">{description}</p>}
        <button className="button button--primary" type="submit" disabled={submitting}><Send size={15} />{submitting ? "Queueing..." : "Queue user profile"}</button>
      </form>
    </section>
  );
}