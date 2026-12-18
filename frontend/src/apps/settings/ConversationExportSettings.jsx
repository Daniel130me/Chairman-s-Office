export function ConversationExportSettings(){
 return <div className="settings-group"><h3>Conversation records</h3><p className="settings-note">Every call, message, colleague call and meeting is stored. Download them as one file (one conversation per line) for testing or training.</p><a className="primary" href="/api/export/conversations" download>Download conversations</a></div>;
}
