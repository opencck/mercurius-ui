/** The sections of a signed-in client. */
export type View = 'private' | 'chats' | 'projects';

/** The state of the connection to the agent, as a client shows it. */
export type ConnectionState = 'idle' | 'connecting' | 'pending' | 'online' | 'offline' | 'refused';
