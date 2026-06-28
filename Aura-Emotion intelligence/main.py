import cv2
import numpy as np
import base64
import json
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from deepface import DeepFace
import uvicorn
import asyncio
from concurrent.futures import ThreadPoolExecutor

executor = ThreadPoolExecutor(max_workers=2)

app = FastAPI()

import os

# Mount the static directory only if it exists (e.g. during local dev)
if os.path.exists("static"):
    app.mount("/static", StaticFiles(directory="static"), name="static")

    @app.get("/")
    async def root():
        return FileResponse('static/index.html')

    @app.get("/{filename}")
    async def get_static_file(filename: str):
        file_path = os.path.join("static", filename)
        if os.path.exists(file_path):
            return FileResponse(file_path)
        return FileResponse('static/index.html')
else:
    @app.get("/")
    async def root():
        return {"status": "Neural Engine Live", "message": "Aura v2 backend running."}

face_cascade = cv2.CascadeClassifier(
    cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
)

def analyze_frame(encoded_data):
    """Run blocking CV + DeepFace analysis in a worker thread."""
    nparr = np.frombuffer(base64.b64decode(encoded_data), np.uint8)
    frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if frame is None:
        return {"emotion": None, "faces": []}

    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    # Apply histogram equalization for better detection in varying lighting
    gray = cv2.equalizeHist(gray)

    # More lenient parameters: scaleFactor=1.1, minNeighbors=3, minSize=30x30
    faces = face_cascade.detectMultiScale(
        gray,
        scaleFactor=1.1,
        minNeighbors=3,
        minSize=(30, 30)
    )

    detected_faces = []
    dominant_emotion = None

    for (x, y, w, h) in faces:
        try:
            face_roi = frame[y:y+h, x:x+w]
            # DeepFace analysis
            # we do not enforce detection because haarcascade already found the face
            predictions = DeepFace.analyze(
                face_roi,
                actions=['emotion'],
                enforce_detection=False
            )

            emotion = predictions[0]['dominant_emotion']
            emotion_scores = predictions[0]['emotion']

            # Use the first face's emotion as the overall dominant emotion
            if dominant_emotion is None:
                dominant_emotion = emotion

            detected_faces.append({
                "x": int(x),
                "y": int(y),
                "w": int(w),
                "h": int(h),
                "emotion": emotion,
                "scores": {k: round(float(v), 2) for k, v in emotion_scores.items()}
            })
        except Exception as e:
            print(f"Error analyzing face: {e}")

    return {"emotion": dominant_emotion, "faces": detected_faces}


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    print("WebSocket client connected")
    try:
        loop = asyncio.get_event_loop()
        while True:
            data = await websocket.receive_text()
            json_data = json.loads(data)

            # Extract base64 image
            image_data = json_data.get("image", "")
            if not image_data:
                continue

            # Remove header "data:image/jpeg;base64,"
            if ',' in image_data:
                encoded_data = image_data.split(',')[1]
            else:
                encoded_data = image_data

            # Run blocking analysis in a thread to avoid blocking the event loop
            result = await loop.run_in_executor(executor, analyze_frame, encoded_data)

            # Send response back to the client
            await websocket.send_json(result)

    except WebSocketDisconnect:
        print("Client disconnected")
    except Exception as e:
        print(f"WebSocket error: {e}")

if __name__ == "__main__":
    print("Starting server. Open http://localhost:8000 in your browser.")
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)