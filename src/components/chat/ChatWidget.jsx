import { useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { Link } from "react-router-dom";
import { apiPost } from "../../utils/api";
import "./ChatWidget.css";

const suggestions = [
  "Vegetarian dishes",
  "Cheapest items",
  "Where is my order?",
];

function getErrorMessage(error) {
  if (error.status === 401 || error.status === 403) {
    return "Please log in to chat with the Sky Park assistant.";
  }
  if (error.status === 429) {
    return "You're sending messages too quickly. Please wait a minute and retry.";
  }
  if (!error.status || error.status >= 500) {
    return "The chat service is unavailable right now. Check your connection and retry.";
  }
  return "Your message couldn't be sent. Please try again.";
}

function ChatWidget() {
  const session = useSelector((state) => state.Auth.session);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [chatError, setChatError] = useState(null);
  const [retryPayload, setRetryPayload] = useState(null);
  const endOfMessagesRef = useRef(null);
  const sendingRef = useRef(false);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [chatError, isOpen, isSending, messages]);

  async function requestReply(message, history) {
    if (sendingRef.current || !session) return;

    sendingRef.current = true;
    setIsSending(true);
    setChatError(null);
    setRetryPayload({ message, history });
    try {
      const result = await apiPost("/chat", { message, history });
      if (typeof result?.reply !== "string") {
        throw new Error("The chat service returned an invalid response.");
      }
      setMessages((currentMessages) => [
        ...currentMessages,
        {
          role: "assistant",
          content: result.reply,
          source: result.source === "basic" ? "basic" : null,
        },
      ]);
      setRetryPayload(null);
    } catch (error) {
      setChatError({
        message: getErrorMessage(error),
        requiresLogin: error.status === 401 || error.status === 403,
      });
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  }

  function sendMessage(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!session || !message || sendingRef.current) return;

    const history = messages.slice(-6).map(({ role, content }) => ({
      role,
      content,
    }));
    setMessages((currentMessages) => [
      ...currentMessages,
      { role: "user", content: message },
    ]);
    setDraft("");
    void requestReply(message, history);
  }

  function retryLastMessage() {
    if (!retryPayload || sendingRef.current) return;
    void requestReply(retryPayload.message, retryPayload.history);
  }

  function sendSuggestion(suggestion) {
    if (!session || sendingRef.current) return;
    const history = messages.slice(-6).map(({ role, content }) => ({
      role,
      content,
    }));
    setMessages((currentMessages) => [
      ...currentMessages,
      { role: "user", content: suggestion },
    ]);
    void requestReply(suggestion, history);
  }

  return (
    <div className="sky-chat-widget">
      {isOpen && (
        <section
          id="sky-chat-panel"
          className="sky-chat-panel"
          role="dialog"
          aria-label="Sky Park assistant chat"
          aria-modal="false"
        >
          <header className="sky-chat-header">
            <div className="sky-chat-heading">
              <span className="sky-chat-avatar" aria-hidden="true">
                <i className="fa-solid fa-utensils"></i>
              </span>
              <div>
                <h2>Sky Park assistant</h2>
                <p>Menu, prices and your orders</p>
              </div>
            </div>
            <button
              type="button"
              className="sky-chat-close"
              onClick={() => setIsOpen(false)}
              aria-label="Close chat"
            >
              <i className="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </header>

          <div className="sky-chat-messages" role="log" aria-live="polite">
            {messages.length === 0 && (
              <div className="sky-chat-welcome">
                Hi! Ask me about our menu, prices, or your recent orders.
              </div>
            )}
            {messages.map((message, index) => (
              <div
                className={`sky-chat-message sky-chat-message-${message.role}`}
                key={`${message.role}-${index}`}
              >
                <div className="sky-chat-bubble">
                  {message.source === "basic" && (
                    <span className="sky-chat-basic-label">basic mode</span>
                  )}
                  <p>{message.content}</p>
                </div>
              </div>
            ))}
            {isSending && (
              <div className="sky-chat-typing" role="status">
                <span>Sky Park is typing</span>
                <span className="sky-chat-typing-dots" aria-hidden="true">
                  ...
                </span>
              </div>
            )}
            <div ref={endOfMessagesRef} />
          </div>

          {!session ? (
            <div className="sky-chat-login-prompt">
              <p>Please login to chat.</p>
              <Link
                to="/login"
                className="sky-chat-login-link"
                onClick={() => setIsOpen(false)}
              >
                Login to continue
              </Link>
            </div>
          ) : (
            <>
              {messages.length === 0 && (
                <div className="sky-chat-suggestions" aria-label="Quick questions">
                  {suggestions.map((suggestion) => (
                    <button
                      type="button"
                      className="sky-chat-suggestion"
                      key={suggestion}
                      disabled={isSending}
                      onClick={() => sendSuggestion(suggestion)}
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              )}
              {chatError && (
                <div className="sky-chat-error" role="alert">
                  <p>{chatError.message}</p>
                  <div className="sky-chat-error-actions">
                    {chatError.requiresLogin && (
                      <Link
                        to="/login"
                        onClick={() => setIsOpen(false)}
                      >
                        Login
                      </Link>
                    )}
                    <button
                      type="button"
                      className="sky-chat-retry"
                      onClick={retryLastMessage}
                      disabled={isSending}
                    >
                      Retry
                    </button>
                  </div>
                </div>
              )}
              <form className="sky-chat-composer" onSubmit={sendMessage}>
                <label className="visually-hidden" htmlFor="sky-chat-input">
                  Your message
                </label>
                <textarea
                  id="sky-chat-input"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="Ask about the menu or your orders..."
                  disabled={isSending}
                />
                <div className="sky-chat-composer-footer">
                  <span aria-live="polite">{draft.length}/500</span>
                  <button
                    type="submit"
                    className="sky-chat-send"
                    disabled={isSending || !draft.trim()}
                    aria-label="Send message"
                  >
                    <i className="fa-solid fa-paper-plane" aria-hidden="true"></i>
                    <span>Send</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </section>
      )}

      <button
        type="button"
        className="sky-chat-launcher"
        onClick={() => setIsOpen((currentOpen) => !currentOpen)}
        aria-expanded={isOpen}
        aria-controls="sky-chat-panel"
        aria-label={isOpen ? "Close Sky Park chat" : "Open Sky Park chat"}
      >
        <i
          className={`fa-solid ${isOpen ? "fa-xmark" : "fa-comments"}`}
          aria-hidden="true"
        ></i>
        <span>{isOpen ? "Close" : "Chat"}</span>
      </button>
    </div>
  );
}

export default ChatWidget;
