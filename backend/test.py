import pyautogui
import time
import random
from datetime import datetime

while True:
    # random small movement
    x = random.randint(-50, 50)
    y = random.randint(-50, 50)
    pyautogui.moveRel(x, y, duration=0.5)

    # occasional key press
    pyautogui.press('shift')

    print(f"Active: {datetime.now().strftime('%d-%m-%Y %I:%M:%S %p')}")

    # random interval (30–90 sec)
    time.sleep(random.randint(30, 90))