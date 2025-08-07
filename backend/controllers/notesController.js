const Note = require("../models/note");
const User = require("../models/user");

const shareNoteWithUser = async (req, res) => {
  const { noteId } = req.params;
  const { collaboratorIdentifier } = req.body; // email or username
  const userId = req.userId;

  try {
    const note = await Note.findById(noteId);
    if (!note) return res.status(404).json({ message: "Note not found" });

    // Only owner can share
    if (!note.owner.equals(userId)) {
      return res
        .status(403)
        .json({ message: "You are not the owner of this note" });
    }

    const collaborator = await User.findOne({
      $or: [
        { email: collaboratorIdentifier },
        { username: collaboratorIdentifier },
      ],
    });

    if (!collaborator) {
      return res.status(404).json({ message: "User not found" });
    }

    // Don't add duplicates or owner
    if (
      collaborator._id.equals(note.owner) ||
      note.collaborators.includes(collaborator._id)
    ) {
      return res.status(400).json({ message: "Already shared with this user" });
    }

    note.collaborators.push(collaborator._id);
    await note.save();

    const io = req.app.get("io");
    io.to(noteId).emit("collaborator-added", { collaborator });
    // socket.emit()
    return res.status(200).json({
      message: "Note shared successfully",
      collaboratorId: collaborator._id,
    });
  } catch (err) {
    console.error("Error sharing note:", err);
    res.status(500).json({ message: "Server error" });
  }
};

const createNotes = async (req, res) => {
  try {
    // Use owner instead of userId
    // console.log("creating notes");
    const newNote = new Note({
      ...req.body,
      owner: req.userId,
      collaborators: [],
    });
    const saved = await newNote.save();
    res.status(201).json(saved);
  } catch (err) {
    res.status(500).json(err.message);
  }
};

const deleteCollab = async (req, res) => {
  const noteId = req.params.id;
  const { collaboratorId } = req.body;
  const userId = req.userId;
  try {
    const note = await Note.findById(noteId);

    if (!note) return res.status(404).json({ message: "Note not found" });

    // Only owner can remove collaborators

    if (!note.owner.equals(userId))
      return res
        .status(403)
        .json({ message: "Only owner can remove collaborators" });

    note.collaborators = note.collaborators.filter(
      (id) => id.toString() !== collaboratorId
    );

    await note.save();
    const io = req.app.get("io");
    io.to(noteId).emit("collaborator-removed", { userId: collaboratorId });

    res
      .status(200)
      .json({ message: "Collaborator removed successfully", note });
  } catch (err) {
    console.error("Remove collaborator error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
};

const getSingleNote = async (req, res) => {
  try {
    const noteId = req.params.id;
    const userId = req.userId;

    const note = await Note.findById(noteId)
      .populate("owner", "username email")
      .populate("collaborators", "username email");

    // console.log(note);

    if (!note) {
      return res.status(404).json({ message: "Note not found" });
    }

    // Check if user is owner or collaborator
    // console.log("/single/notes *******************");
    // console.log(note.owner);
    // console.log(userId);

    const isOwner = note.owner._id.toString() === userId;
    const isCollaborator = note.collaborators.some(
      (collaborator) => collaborator._id.toString() === userId
    );
    if (!isOwner && !isCollaborator) {
      return res.status(403).json({ message: "Access denied" });
    }
    const noteObj = note.toObject();
    noteObj.isOwner = isOwner;

    res.json(noteObj);
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Server error" });
  }
};

const getNotes = async (req, res) => {
  try {
    const userId = req.userId;

    // Return notes where user is owner or collaborator
    const notes = await Note.find({
      $or: [{ owner: userId }, { collaborators: userId }],
    }).sort({ updatedAt: -1 });

    res.json(notes);
  } catch (err) {
    res.status(500).json(err.message);
  }
};

const updateNotes = async (req, res) => {
  try {
    const noteId = req.params.id;
    const userId = req.userId;

    const note = await Note.findById(noteId);
    if (!note) {
      return res.status(404).json({ message: "Note not found" });
    }

    // Only owner or collaborators can update
    if (
      note.owner.toString() !== userId &&
      !note.collaborators.includes(userId)
    ) {
      return res.status(403).json({ message: "Access denied" });
    }

    const updated = await Note.findByIdAndUpdate(
      noteId,
      { $set: req.body },
      { new: true }
    );
    res.json(updated);
  } catch (err) {
    res.status(500).json(err.message);
  }
};

const deleteNotes = async (req, res) => {
  try {
    const noteId = req.params.id;
    const userId = req.userId;

    const note = await Note.findById(noteId);
    if (!note) {
      return res.status(404).json("Note not found");
    }

    // Only owner can delete
    if (note.owner.toString() !== userId) {
      return res.status(403).json("Only owner can delete note");
    }

    await Note.findByIdAndDelete(noteId);
    res.json("Note deleted");
  } catch (err) {
    res.status(500).json(err.message);
  }
};

module.exports = {
  createNotes,
  getNotes,
  getSingleNote,
  updateNotes,
  deleteNotes,
  shareNoteWithUser,
  deleteCollab,
};
