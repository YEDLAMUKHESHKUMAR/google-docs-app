const express = require("express");
const { verifyToken } = require("../middleware/authMiddleware");
const {
  createNotes,
  updateNotes,
  deleteNotes,
  getNotes,
  getSingleNote,
  shareNoteWithUser,
  deleteCollab,
} = require("../controllers/notesController");

const router = express.Router();

router.post("/", verifyToken, createNotes);
router.post("/share/:noteId", verifyToken, shareNoteWithUser);
router.get("/:id", verifyToken, getSingleNote);
router.delete("/remove-collaborator/:id/", verifyToken, deleteCollab);
router.get("/", verifyToken, getNotes);
router.put("/:id", verifyToken, updateNotes);
router.delete("/:id", verifyToken, deleteNotes);

// router.post("/", verifyToken, createNotes);

module.exports = router;
